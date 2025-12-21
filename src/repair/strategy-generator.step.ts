import type { EventConfig } from 'motia'
import { z } from 'zod'
import { GroqService } from '../services/llm/groq-service.js'
import type { BulkPauseCompletedEvent } from '../types/events.js'
import type { RepairStrategy } from '../types/repair-strategy.js'

export const config: EventConfig = {
  name: 'StrategyGenerator',
  type: 'event',
  flows: ['incident-management'],
  subscribes: ['strategy-generation-requested'],
  emits: ['strategies-generated', 'escalate-to-human'],
  description: 'Generates repair strategies using LLM analysis for incident resolution',
  input: z.object({
    incidentId: z.string(),
    signature: z.string(),
    totalWorkflows: z.number(),
    successfulPauses: z.number(),
    failedPauses: z.number(),
    errorType: z.string(),
    errorDetails: z.string(),
    completedAt: z.string(),
    requestedAt: z.string().optional(),
    fallbackReason: z.string().optional()
  })
}

export const handler = async (data: any, { emit, logger, state }: any) => {
  const { incidentId, signature, errorType, errorDetails, fallbackReason } = data

  if (fallbackReason) {
    logger.info('Strategy generation started (Fallback)', {
      incidentId,
      signature,
      errorType,
      fallbackReason
    })
  } else {
    logger.info('Strategy generation started', {
      incidentId,
      signature,
      errorType
    })
  }

  const startTime = Date.now()

  try {
    // Get incident details for additional context
    const incident = await state.get('incidents', signature)
    if (!incident) {
      throw new Error(`Incident not found: ${signature}`)
    }

    // Get affected step code if available
    const affectedStepCode = await getAffectedStepCode(incident, state, logger)

    // Initialize Groq service
    const groqService = new GroqService()

    logger.info('Generating repair strategies using Groq LLM', {
      incidentId,
      errorType,
      model: 'llama-3.1-70b-versatile'
    })

    // Generate exactly 5 diverse repair strategies (Requirement 4.1, 4.2)
    const strategies = await groqService.generateRepairStrategies(
      incidentId,
      errorType,
      errorDetails,
      affectedStepCode
    )

    logger.info('Strategies generated successfully', {
      incidentId,
      strategiesCount: strategies.length,
      strategyTypes: strategies.map(s => s.type)
    })

    // Validate each strategy is executable (Requirement 4.3)
    const validatedStrategies: RepairStrategy[] = []
    const invalidStrategies: string[] = []

    for (const strategy of strategies) {
      if (groqService.validateStrategy(strategy)) {
        validatedStrategies.push(strategy)
        logger.info('Strategy validated', {
          strategyId: strategy.strategyId,
          type: strategy.type,
          confidence: strategy.confidence
        })
      } else {
        invalidStrategies.push(strategy.strategyId)
        logger.warn('Strategy validation failed', {
          strategyId: strategy.strategyId,
          type: strategy.type,
          reason: 'Invalid or non-executable patch code'
        })
      }
    }

    // Ensure we have exactly 5 valid strategies (Requirement 4.1)
    if (validatedStrategies.length !== 5) {
      throw new Error(`Expected 5 valid strategies, got ${validatedStrategies.length}. Invalid: ${invalidStrategies.join(', ')}`)
    }

    // Store strategies in state management
    for (const strategy of validatedStrategies) {
      await state.set('repair-strategies', strategy.strategyId, strategy)
    }

    // Update incident with strategy information
    incident.status = 'RACING' // Next phase after strategy generation
    incident.strategiesTested = validatedStrategies.length
    incident.generatedAt = new Date().toISOString()
    await state.set('incidents', signature, incident)

    const generationDuration = Date.now() - startTime

    logger.info('Strategy generation completed successfully', {
      incidentId,
      strategiesGenerated: validatedStrategies.length,
      generationDurationMs: generationDuration
    })

    // Emit STRATEGIES_GENERATED event (Requirement 4.4)
    await emit({
      topic: 'strategies-generated',
      data: {
        incidentId,
        signature,
        strategies: validatedStrategies,
        generationMethod: 'llm',
        totalStrategies: validatedStrategies.length,
        generatedAt: new Date().toISOString(),
        llmModel: 'llama-3.1-70b-versatile',
        generationDurationMs: generationDuration
      }
    })

    logger.info('STRATEGIES_GENERATED event emitted', {
      incidentId,
      strategiesCount: validatedStrategies.length
    })

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'

    logger.error('Strategy generation failed', {
      incidentId,
      error: errorMessage,
      stack: error instanceof Error ? error.stack : undefined,
      generationDurationMs: Date.now() - startTime
    })

    // Update incident status to indicate failure (Requirement 4.5)
    const incident = await state.get('incidents', signature)
    if (incident) {
      incident.status = 'ESCALATED'
      incident.escalationReason = 'Strategy generation failed'
      incident.escalationDetails = errorMessage
      await state.set('incidents', signature, incident)
    }

    // Escalate to manual intervention (Requirement 4.5)
    await emit({
      topic: 'escalate-to-human',
      data: {
        incidentId,
        signature,
        reason: 'Strategy generation failed',
        error: errorMessage,
        phase: 'strategy-generation',
        escalatedAt: new Date().toISOString(),
        context: {
          errorType,
          errorDetails,
          generationDurationMs: Date.now() - startTime
        }
      }
    })

    logger.info('Escalated to human intervention due to strategy generation failure', {
      incidentId,
      reason: errorMessage
    })

    // Don't throw - let the system continue with other incidents
  }
}

/**
 * Retrieves affected step code for better strategy generation context
 */
async function getAffectedStepCode(
  incident: any,
  state: any,
  logger: any
): Promise<string | undefined> {
  try {
    // In a real implementation, this would retrieve the actual step code
    // from the workflow definition or step registry

    // For now, we'll return a placeholder or try to get it from stored metadata
    const stepCodeKey = `step-code-${incident.affectedWorkflowType}`
    const stepCode = await state.get('step-definitions', stepCodeKey)

    if (stepCode) {
      logger.info('Retrieved affected step code', {
        incidentId: incident.incidentId,
        workflowType: incident.affectedWorkflowType
      })
      return stepCode.code || stepCode.definition
    }

    logger.info('No step code available for strategy generation', {
      incidentId: incident.incidentId,
      workflowType: incident.affectedWorkflowType
    })

    return undefined

  } catch (error) {
    logger.warn('Failed to retrieve step code', {
      incidentId: incident.incidentId,
      error: error instanceof Error ? error.message : 'Unknown error'
    })
    return undefined
  }
}