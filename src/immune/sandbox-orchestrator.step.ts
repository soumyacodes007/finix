import type { EventConfig } from 'motia'
import { z } from 'zod'
import { calculateFitnessScore, selectWinningStrategy, getSandboxSummary } from '../utils/fitness-scoring.js'
import { IncidentStreamPublisher } from '../services/streaming/stream-publisher.js'
import type { StrategiesGeneratedEvent } from '../types/events.js'
import type { SandboxResult, SandboxStatus } from '../types/strategy.js'

export const config: EventConfig = {
  name: 'SandboxOrchestrator',
  type: 'event',
  flows: ['incident-management'],
  subscribes: ['strategies-generated'],
  emits: ['winner-selected', 'escalate-to-human'],
  description: 'Orchestrates parallel testing of repair strategies in isolated sandbox environments',
  input: z.object({
    incidentId: z.string(),
    signature: z.string(),
    strategies: z.array(z.object({
      strategyId: z.string(),
      incidentId: z.string(),
      type: z.enum(['MODEL_SWAP', 'TIMEOUT_ADJUSTMENT', 'RETRY_LOGIC', 'FALLBACK_IMPLEMENTATION', 'PARAMETER_TUNING']),
      description: z.string(),
      patchCode: z.string(),
      generationMethod: z.enum(['llm', 'template', 'antibody']),
      confidence: z.number(),
      estimatedCost: z.number().optional(),
      estimatedDuration: z.number().optional(),
      createdAt: z.string()
    })),
    generationMethod: z.enum(['llm', 'template', 'antibody']),
    totalStrategies: z.number(),
    generatedAt: z.string(),
    llmModel: z.string().optional(),
    generationDurationMs: z.number().optional()
  })
}

export const handler = async (data: any, { emit, logger, state, streamPublisher }: any) => {
  const { incidentId, signature, strategies } = data as StrategiesGeneratedEvent

  logger.info('Sandbox racing started', {
    incidentId,
    signature,
    strategiesCount: strategies.length
  })

  const incidentStreamer = new IncidentStreamPublisher(streamPublisher)
  const startTime = Date.now()

  // Stream sandbox racing phase start (Requirement 9.1)
  await incidentStreamer.publishIncidentProgress({
    incidentId,
    phase: 'sandbox_racing',
    timestamp: new Date().toISOString(),
    details: {
      strategiesGenerated: strategies.length
    }
  })

  try {
    // Validate we have exactly 5 strategies (Requirement 5.1)
    if (strategies.length !== 5) {
      throw new Error(`Expected 5 strategies for sandbox racing, got ${strategies.length}`)
    }

    // Create 5 isolated sandbox workflow instances (Requirement 5.1)
    const sandboxPromises = strategies.map(async (strategy, index) => {
      const sandboxId = `sandbox-${incidentId}-${index + 1}`

      logger.info('Creating sandbox instance', {
        sandboxId,
        strategyId: strategy.strategyId,
        strategyType: strategy.type
      })

      // Stream sandbox start (Requirement 9.2)
      await incidentStreamer.publishStrategyRacing({
        incidentId,
        strategyId: strategy.strategyId,
        sandboxId,
        status: 'started',
        timestamp: new Date().toISOString(),
        strategyDetails: {
          type: strategy.type,
          description: strategy.description
        }
      })

      return await runStrategyInSandbox(
        sandboxId,
        strategy,
        state,
        logger,
        incidentStreamer
      )
    })

    // Run all sandboxes in parallel with 60-second timeout (Requirement 5.2, 5.5)
    const timeoutMs = 60000 // 60 seconds
    const sandboxResults = await Promise.allSettled(
      sandboxPromises.map(promise =>
        Promise.race([
          promise,
          new Promise<SandboxResult>((_, reject) =>
            setTimeout(() => reject(new Error('Sandbox timeout')), timeoutMs)
          )
        ])
      )
    )

    // Process sandbox results (Requirement 5.3)
    const processedResults: SandboxResult[] = []

    for (let i = 0; i < sandboxResults.length; i++) {
      const result = sandboxResults[i]
      const strategy = strategies[i]
      const sandboxId = `sandbox-${incidentId}-${i + 1}`

      if (result.status === 'fulfilled') {
        processedResults.push(result.value)
        logger.info('Sandbox completed successfully', {
          sandboxId,
          strategyId: strategy.strategyId,
          status: result.value.status,
          durationMs: result.value.durationMs,
          costIncurred: result.value.costIncurred,
          fitnessScore: result.value.fitnessScore
        })
      } else {
        // Handle timeout or failure
        const timeoutResult: SandboxResult = {
          sandboxId,
          strategyId: strategy.strategyId,
          status: 'TIMEOUT',
          durationMs: timeoutMs,
          costIncurred: strategy.estimatedCost || 0,
          fitnessScore: calculateFitnessScore('TIMEOUT', strategy.estimatedCost || 0, timeoutMs),
          errorMessage: result.reason instanceof Error ? result.reason.message : 'Sandbox timeout',
          completedAt: new Date().toISOString()
        }

        processedResults.push(timeoutResult)

        logger.warn('Sandbox failed or timed out', {
          sandboxId,
          strategyId: strategy.strategyId,
          error: result.reason instanceof Error ? result.reason.message : 'Unknown error'
        })
      }
    }

    // Store all sandbox results in state management
    for (const result of processedResults) {
      await state.set('sandbox-results', result.sandboxId, result)
    }

    // Stream all strategy results (Requirement 9.2)
    await incidentStreamer.publishStrategyResults(
      incidentId,
      processedResults.map(result => ({
        strategyId: result.strategyId,
        sandboxId: result.sandboxId,
        type: strategies.find(s => s.strategyId === result.strategyId)?.type || 'PARAMETER_TUNING',
        description: strategies.find(s => s.strategyId === result.strategyId)?.description || '',
        status: mapSandboxStatusToStreamStatus(result.status),
        durationMs: result.durationMs,
        costIncurred: result.costIncurred,
        fitnessScore: result.fitnessScore,
        errorMessage: result.errorMessage,
        isWinner: false // Will be updated below
      }))
    )

    // Calculate fitness scores and select winner (Requirement 5.4, 5.5)
    const winner = selectWinningStrategy(processedResults)
    const summary = getSandboxSummary(processedResults)

    const racingDuration = Date.now() - startTime

    logger.info('Sandbox racing completed', {
      incidentId,
      totalSandboxes: processedResults.length,
      successful: summary.successful,
      failed: summary.failed,
      timedOut: summary.timedOut,
      avgDuration: summary.avgDuration,
      totalCost: summary.totalCost,
      racingDurationMs: racingDuration,
      hasWinner: summary.hasWinner,
      winnerStrategyId: winner?.strategyId
    })

    // Update incident with sandbox results
    const incident = await state.get('incidents', signature)
    if (incident) {
      incident.status = winner ? 'DEPLOYING' : 'ESCALATED'
      incident.sandboxResults = processedResults.length
      incident.successfulSandboxes = summary.successful
      incident.winnerStrategyId = winner?.strategyId
      incident.racingCompletedAt = new Date().toISOString()
      await state.set('incidents', signature, incident)
    }

    if (winner) {
      // Stream winner selection (Requirement 9.1)
      await incidentStreamer.publishIncidentProgress({
        incidentId,
        phase: 'winner_selected',
        timestamp: new Date().toISOString(),
        details: {
          winningStrategyId: winner.strategyId
        }
      })

      // Update winner in strategy results stream
      await incidentStreamer.publishStrategyRacing({
        incidentId,
        strategyId: winner.strategyId,
        sandboxId: winner.sandboxId,
        status: 'completed',
        timestamp: new Date().toISOString(),
        metrics: {
          durationMs: winner.durationMs,
          costIncurred: winner.costIncurred,
          fitnessScore: winner.fitnessScore
        },
        strategyDetails: {
          type: strategies.find(s => s.strategyId === winner.strategyId)?.type || 'PARAMETER_TUNING',
          description: strategies.find(s => s.strategyId === winner.strategyId)?.description || '',
          isWinner: true
        }
      })

      // Emit WINNER_SELECTED event (Requirement 5.5)
      await emit({
        topic: 'winner-selected',
        data: {
          incidentId,
          signature,
          winningStrategy: {
            strategyId: winner.strategyId,
            patchCode: strategies.find(s => s.strategyId === winner.strategyId)?.patchCode || '',
            fitnessScore: winner.fitnessScore,
            status: winner.status,
            durationMs: winner.durationMs,
            costIncurred: winner.costIncurred
          },
          allResults: processedResults,
          racingDurationMs: racingDuration,
          selectedAt: new Date().toISOString()
        }
      })

      logger.info('WINNER_SELECTED event emitted', {
        incidentId,
        winnerStrategyId: winner.strategyId,
        fitnessScore: winner.fitnessScore
      })
    } else {
      // All strategies failed - escalate to human (Requirement 5.5)
      await emit({
        topic: 'escalate-to-human',
        data: {
          incidentId,
          signature,
          reason: 'All sandbox strategies failed',
          phase: 'sandbox-racing',
          escalatedAt: new Date().toISOString(),
          context: {
            totalStrategies: strategies.length,
            sandboxResults: processedResults.length,
            successful: summary.successful,
            failed: summary.failed,
            timedOut: summary.timedOut,
            racingDurationMs: racingDuration
          }
        }
      })

      logger.warn('All strategies failed - escalated to human intervention', {
        incidentId,
        totalStrategies: strategies.length,
        successful: summary.successful,
        failed: summary.failed,
        timedOut: summary.timedOut
      })
    }

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'

    logger.error('Sandbox racing failed', {
      incidentId,
      error: errorMessage,
      stack: error instanceof Error ? error.stack : undefined,
      racingDurationMs: Date.now() - startTime
    })

    // Update incident status to indicate failure
    const incident = await state.get('incidents', signature)
    if (incident) {
      incident.status = 'ESCALATED'
      incident.escalationReason = 'Sandbox racing failed'
      incident.escalationDetails = errorMessage
      await state.set('incidents', signature, incident)
    }

    // Escalate to manual intervention
    await emit({
      topic: 'escalate-to-human',
      data: {
        incidentId,
        signature,
        reason: 'Sandbox racing system failure',
        error: errorMessage,
        phase: 'sandbox-racing',
        escalatedAt: new Date().toISOString(),
        context: {
          strategiesCount: strategies.length,
          racingDurationMs: Date.now() - startTime
        }
      }
    })

    logger.info('Escalated to human intervention due to sandbox racing failure', {
      incidentId,
      reason: errorMessage
    })

    // Don't throw - let the system continue with other incidents
  }
}

/**
 * Runs a single repair strategy in an isolated sandbox environment
 * Implements Requirements 5.1, 5.2, 5.3
 */
async function runStrategyInSandbox(
  sandboxId: string,
  strategy: any,
  state: any,
  logger: any,
  incidentStreamer: IncidentStreamPublisher
): Promise<SandboxResult> {
  const startTime = Date.now()

  try {
    logger.info('Starting sandbox execution', {
      sandboxId,
      strategyId: strategy.strategyId,
      strategyType: strategy.type
    })

    // Stream sandbox running status (Requirement 9.2)
    await incidentStreamer.publishStrategyRacing({
      incidentId: strategy.incidentId,
      strategyId: strategy.strategyId,
      sandboxId,
      status: 'running',
      timestamp: new Date().toISOString(),
      metrics: {
        durationMs: 0,
        costIncurred: 0
      }
    })

    // Add a visual delay to simulate thinking/analysis
    await new Promise(resolve => setTimeout(resolve, 500 + Math.random() * 1000))

    // Apply repair strategy to sandbox instance (Requirement 5.2)
    const patchResult = await applySandboxPatch(sandboxId, strategy, logger)

    // Update stream with progress
    await incidentStreamer.publishStrategyRacing({
      incidentId: strategy.incidentId,
      strategyId: strategy.strategyId,
      sandboxId,
      status: 'running',
      timestamp: new Date().toISOString(),
      metrics: {
        durationMs: Date.now() - startTime,
        costIncurred: 0.05
      }
    })

    // Simulate workflow execution with the applied patch
    const executionResult = await executeSandboxWorkflow(sandboxId, strategy, logger)

    const durationMs = Date.now() - startTime
    const costIncurred = calculateSandboxCost(strategy, durationMs)
    const status: SandboxStatus = executionResult.success ? 'SUCCESS' : 'FAILED'

    // Calculate fitness score (Requirement 5.4)
    const fitnessScore = calculateFitnessScore(status, costIncurred, durationMs)

    const result: SandboxResult = {
      sandboxId,
      strategyId: strategy.strategyId,
      status,
      durationMs,
      costIncurred,
      fitnessScore,
      errorMessage: executionResult.success ? undefined : executionResult.error,
      completedAt: new Date().toISOString()
    }

    // Stream sandbox completion (Requirement 9.2)
    await incidentStreamer.publishStrategyRacing({
      incidentId: strategy.incidentId,
      strategyId: strategy.strategyId,
      sandboxId,
      status: 'completed',
      timestamp: new Date().toISOString(),
      metrics: {
        durationMs,
        costIncurred,
        fitnessScore
      }
    })

    logger.info('Sandbox execution completed', {
      sandboxId,
      strategyId: strategy.strategyId,
      status,
      durationMs,
      costIncurred,
      fitnessScore,
      success: executionResult.success
    })

    return result

  } catch (error) {
    const durationMs = Date.now() - startTime
    const costIncurred = calculateSandboxCost(strategy, durationMs)
    const errorMessage = error instanceof Error ? error.message : 'Unknown sandbox error'

    logger.error('Sandbox execution failed', {
      sandboxId,
      strategyId: strategy.strategyId,
      error: errorMessage,
      durationMs
    })

    return {
      sandboxId,
      strategyId: strategy.strategyId,
      status: 'FAILED',
      durationMs,
      costIncurred,
      fitnessScore: calculateFitnessScore('FAILED', costIncurred, durationMs),
      errorMessage,
      completedAt: new Date().toISOString()
    }
  }
}

/**
 * Applies a repair strategy patch to a sandbox instance
 */
async function applySandboxPatch(
  sandboxId: string,
  strategy: any,
  logger: any
): Promise<{ success: boolean; error?: string }> {
  try {
    // In a real implementation, this would:
    // 1. Create an isolated workflow instance
    // 2. Apply the strategy patch to the workflow configuration
    // 3. Validate the patch was applied correctly

    logger.info('Applying strategy patch to sandbox', {
      sandboxId,
      strategyId: strategy.strategyId,
      strategyType: strategy.type
    })

    // Parse and validate the patch code
    const patchData = JSON.parse(strategy.patchCode)

    // Simulate patch application based on strategy type
    switch (strategy.type) {
      case 'MODEL_SWAP':
        // Simulate changing model configuration
        if (!patchData.model || !patchData.provider) {
          throw new Error('Invalid model swap patch: missing model or provider')
        }
        break

      case 'TIMEOUT_ADJUSTMENT':
        // Simulate changing timeout settings
        if (!patchData.timeout || patchData.timeout <= 0) {
          throw new Error('Invalid timeout patch: missing or invalid timeout value')
        }
        break

      case 'RETRY_LOGIC':
        // Simulate adding retry configuration
        if (!patchData.maxRetries || patchData.maxRetries <= 0) {
          throw new Error('Invalid retry patch: missing or invalid maxRetries')
        }
        break

      case 'FALLBACK_IMPLEMENTATION':
        // Simulate adding fallback configuration
        if (!patchData.fallbackModel) {
          throw new Error('Invalid fallback patch: missing fallbackModel')
        }
        break

      case 'PARAMETER_TUNING':
        // Simulate parameter adjustments
        if (!patchData.batchSize || patchData.batchSize <= 0) {
          throw new Error('Invalid parameter patch: missing or invalid batchSize')
        }
        break

      default:
        throw new Error(`Unknown strategy type: ${strategy.type}`)
    }

    logger.info('Strategy patch applied successfully', {
      sandboxId,
      strategyId: strategy.strategyId
    })

    return { success: true }

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown patch error'

    logger.error('Failed to apply strategy patch', {
      sandboxId,
      strategyId: strategy.strategyId,
      error: errorMessage
    })

    return { success: false, error: errorMessage }
  }
}

/**
 * Executes a workflow in the sandbox with the applied strategy
 */
async function executeSandboxWorkflow(
  sandboxId: string,
  strategy: any,
  logger: any
): Promise<{ success: boolean; error?: string }> {
  try {
    // In a real implementation, this would:
    // 1. Execute the workflow with the patched configuration
    // 2. Monitor for success/failure
    // 3. Capture execution metrics

    logger.info('Executing sandbox workflow', {
      sandboxId,
      strategyId: strategy.strategyId
    })

    // Simulate workflow execution with different success rates based on strategy type
    const successProbability = getStrategySuccessProbability(strategy.type)
    const executionDelay = getStrategyExecutionDelay(strategy.type)

    // Simulate execution time
    await new Promise(resolve => setTimeout(resolve, executionDelay))

    // Simulate success/failure based on strategy type
    const success = Math.random() < successProbability

    if (success) {
      logger.info('Sandbox workflow executed successfully', {
        sandboxId,
        strategyId: strategy.strategyId,
        executionDelay
      })

      return { success: true }
    } else {
      const error = `Simulated failure for ${strategy.type} strategy`

      logger.warn('Sandbox workflow execution failed', {
        sandboxId,
        strategyId: strategy.strategyId,
        error,
        executionDelay
      })

      return { success: false, error }
    }

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown execution error'

    logger.error('Sandbox workflow execution error', {
      sandboxId,
      strategyId: strategy.strategyId,
      error: errorMessage
    })

    return { success: false, error: errorMessage }
  }
}

/**
 * Calculates the cost incurred by running a strategy in sandbox
 */
function calculateSandboxCost(strategy: any, durationMs: number): number {
  // Base cost for sandbox execution
  const baseCost = 0.10 // $0.10 base cost

  // Duration-based cost (per second)
  const durationCost = (durationMs / 1000) * 0.01 // $0.01 per second

  // Strategy-specific cost multipliers
  const costMultipliers = {
    'MODEL_SWAP': 1.5, // More expensive due to model loading
    'TIMEOUT_ADJUSTMENT': 1.0, // Standard cost
    'RETRY_LOGIC': 1.2, // Slightly more due to retry overhead
    'FALLBACK_IMPLEMENTATION': 1.3, // More due to fallback complexity
    'PARAMETER_TUNING': 1.1 // Slightly more due to parameter optimization
  }

  const multiplier = costMultipliers[strategy.type as keyof typeof costMultipliers] || 1.0

  return (baseCost + durationCost) * multiplier
}

/**
 * Gets the success probability for different strategy types (for simulation)
 */
function getStrategySuccessProbability(strategyType: string): number {
  const probabilities = {
    'MODEL_SWAP': 0.8, // High success rate
    'TIMEOUT_ADJUSTMENT': 0.7, // Good success rate
    'RETRY_LOGIC': 0.75, // Good success rate
    'FALLBACK_IMPLEMENTATION': 0.85, // Very high success rate
    'PARAMETER_TUNING': 0.65 // Moderate success rate
  }

  return probabilities[strategyType as keyof typeof probabilities] || 0.5
}

/**
 * Gets the execution delay for different strategy types (for simulation)
 */
function getStrategyExecutionDelay(strategyType: string): number {
  const delays = {
    'MODEL_SWAP': 2000, // 2 seconds (model loading time)
    'TIMEOUT_ADJUSTMENT': 500, // 0.5 seconds
    'RETRY_LOGIC': 1000, // 1 second
    'FALLBACK_IMPLEMENTATION': 1500, // 1.5 seconds
    'PARAMETER_TUNING': 800 // 0.8 seconds
  }

  return delays[strategyType as keyof typeof delays] || 1000
}

/**
 * Maps SandboxStatus to StrategyRacingEvent status
 */
function mapSandboxStatusToStreamStatus(status: SandboxStatus): 'started' | 'running' | 'completed' | 'failed' | 'timeout' {
  switch (status) {
    case 'SUCCESS':
      return 'completed'
    case 'FAILED':
      return 'failed'
    case 'TIMEOUT':
      return 'timeout'
    default:
      return 'failed'
  }
}