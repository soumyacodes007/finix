import type { EventConfig } from 'motia'
import { z } from 'zod'
import { AntibodyManager } from '../services/antibody/antibody-manager.js'
import { IncidentStreamPublisher } from '../services/streaming/stream-publisher.js'

export const config: EventConfig = {
  name: 'AntibodyApplicator',
  type: 'event',
  flows: ['incident-management'],
  subscribes: ['bulk-pause-completed'],
  emits: ['antibody-applied', 'strategies-generated'],
  description: 'Checks for matching antibodies and applies them directly, or falls back to strategy generation',
  input: z.object({
    incidentId: z.string(),
    signature: z.string(),
    totalWorkflows: z.number(),
    successfulPauses: z.number(),
    failedPauses: z.number(),
    pauseResults: z.array(z.object({
      workflowId: z.string(),
      status: z.enum(['success', 'failed']),
      snapshotId: z.string().optional(),
      error: z.string().optional()
    })),
    errorType: z.enum(['RATE_LIMIT_ERROR', 'TIMEOUT_ERROR', 'BUDGET_EXCEEDED']),
    errorDetails: z.string(),
    completedAt: z.string()
  })
}

export const handler = async ({ data, emit, logger, state, streamPublisher }: any) => {
  const { incidentId, signature, errorType, errorDetails } = data

  logger.info('Antibody application check started', {
    incidentId,
    signature,
    errorType
  })

  const antibodyManager = new AntibodyManager(state, logger)
  const incidentStreamer = new IncidentStreamPublisher(streamPublisher)
  const applicationStartTime = Date.now()

  // Stream antibody check phase (Requirement 9.1)
  await incidentStreamer.publishIncidentProgress({
    incidentId,
    phase: 'antibody_check',
    timestamp: new Date().toISOString(),
    details: {
      signature,
      errorType
    }
  })

  try {
    // Check for matching antibodies (Requirement 7.2)
    const antibodyMatch = await antibodyManager.findMatchingAntibody(signature)

    if (!antibodyMatch.found || !antibodyMatch.antibody) {
      logger.info('No matching antibody found - proceeding to strategy generation', {
        incidentId,
        signature
      })

      // No antibody found, emit event to trigger strategy generation
      await emit({
        topic: 'strategies-generated',
        data: {
          incidentId,
          signature,
          strategies: [], // Empty - will be populated by strategy generator
          generationMethod: 'fallback_to_generation',
          totalStrategies: 0,
          generatedAt: new Date().toISOString(),
          fallbackReason: 'No matching antibody found'
        }
      })

      return
    }

    const antibody = antibodyMatch.antibody

    // Check if antibody meets confidence threshold (Requirement 7.3)
    if (!antibodyManager.isAntibodyApplicable(antibody, antibodyMatch.confidenceThreshold)) {
      logger.info('Antibody confidence too low - proceeding to strategy generation', {
        incidentId,
        signature,
        antibodyId: antibody.antibodyId,
        confidenceScore: antibody.confidenceScore,
        confidenceThreshold: antibodyMatch.confidenceThreshold
      })

      // Antibody confidence too low, fall back to strategy generation
      await emit({
        topic: 'strategies-generated',
        data: {
          incidentId,
          signature,
          strategies: [], // Empty - will be populated by strategy generator
          generationMethod: 'fallback_to_generation',
          totalStrategies: 0,
          generatedAt: new Date().toISOString(),
          fallbackReason: `Antibody confidence ${antibody.confidenceScore} below threshold ${antibodyMatch.confidenceThreshold}`
        }
      })

      return
    }

    logger.info('Applying high-confidence antibody directly', {
      incidentId,
      signature,
      antibodyId: antibody.antibodyId,
      confidenceScore: antibody.confidenceScore,
      timesApplied: antibody.timesApplied,
      successRate: antibody.successRate
    })

    // Get incident details for affected workflows
    const incident = await state.get('incidents', signature)
    if (!incident) {
      throw new Error(`Incident not found for signature: ${signature}`)
    }

    // Stream instant healing process (Requirement 9.4)
    await incidentStreamer.publishInstantHealing(
      incidentId,
      antibody.antibodyId,
      {
        signature: antibody.incidentSignature,
        confidenceScore: antibody.confidenceScore,
        timesApplied: antibody.timesApplied,
        successRate: antibody.successRate,
        avgRecoveryTimeMs: antibody.avgRecoveryTimeMs,
        strategyType: determineStrategyType(antibody.strategyCode)
      },
      0, // Will be updated after application
      incident.affectedWorkflowIds?.length || 0,
      0 // Will be calculated after application
    )

    // Apply the antibody directly to production
    const applicationResult = await applyAntibodyToProduction(
      antibody,
      incident,
      state,
      logger
    )

    if (!applicationResult.success) {
      throw new Error(`Antibody application failed: ${applicationResult.error}`)
    }

    const applicationDuration = Date.now() - applicationStartTime

    // Update antibody usage statistics (Requirement 7.4)
    await antibodyManager.updateAntibodyUsage(
      antibody.antibodyId,
      true, // Assume success for now - will be updated based on actual results
      applicationDuration
    )

    // Update incident status
    incident.status = 'RESOLVED'
    incident.resolvedAt = new Date().toISOString()
    incident.resolutionMethod = 'antibody'
    incident.appliedAntibodyId = antibody.antibodyId
    incident.resolutionDurationMs = applicationDuration
    await state.set('incidents', signature, incident)

    logger.info('Antibody applied successfully', {
      incidentId,
      antibodyId: antibody.antibodyId,
      applicationDurationMs: applicationDuration,
      affectedWorkflows: incident.affectedWorkflowIds?.length || 0
    })

    // Stream antibody applied phase (Requirement 9.1)
    await incidentStreamer.publishIncidentProgress({
      incidentId,
      phase: 'antibody_applied',
      timestamp: new Date().toISOString(),
      details: {
        antibodyId: antibody.antibodyId,
        affectedWorkflowCount: incident.affectedWorkflowIds?.length || 0,
        resolutionTimeMs: applicationDuration
      }
    })

    // Emit ANTIBODY_APPLIED event (Requirement 7.5)
    await emit({
      topic: 'antibody-applied',
      data: {
        incidentId,
        signature,
        antibodyId: antibody.antibodyId,
        affectedWorkflowIds: incident.affectedWorkflowIds || [],
        applicationDurationMs: applicationDuration,
        appliedAt: new Date().toISOString(),
        antibodyDetails: {
          confidenceScore: antibody.confidenceScore,
          timesApplied: antibody.timesApplied + 1,
          successRate: antibody.successRate,
          strategyCode: antibody.strategyCode,
          avgRecoveryTimeMs: antibody.avgRecoveryTimeMs
        }
      }
    })

    logger.info('ANTIBODY_APPLIED event emitted - triggering bulk resume', {
      incidentId,
      antibodyId: antibody.antibodyId,
      affectedWorkflows: incident.affectedWorkflowIds?.length || 0
    })

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown antibody application error'
    const applicationDuration = Date.now() - applicationStartTime
    
    logger.error('Antibody application failed', {
      incidentId,
      signature,
      error: errorMessage,
      stack: error instanceof Error ? error.stack : undefined,
      applicationDurationMs: applicationDuration
    })

    // Update incident status to indicate antibody application failure
    const incident = await state.get('incidents', signature)
    if (incident) {
      incident.status = 'ESCALATED'
      incident.escalationReason = 'Antibody application failed'
      incident.escalationDetails = errorMessage
      incident.antibodyApplicationFailedAt = new Date().toISOString()
      await state.set('incidents', signature, incident)
    }

    // Fall back to strategy generation on antibody application failure
    await emit({
      topic: 'strategies-generated',
      data: {
        incidentId,
        signature,
        strategies: [], // Empty - will be populated by strategy generator
        generationMethod: 'fallback_to_generation',
        totalStrategies: 0,
        generatedAt: new Date().toISOString(),
        fallbackReason: `Antibody application failed: ${errorMessage}`
      }
    })

    logger.info('Falling back to strategy generation due to antibody application failure', {
      incidentId,
      reason: errorMessage
    })

    // Don't throw - let the system continue with strategy generation
  }
}

/**
 * Applies an antibody directly to production configuration
 * Similar to patch deployment but using stored antibody strategy
 */
async function applyAntibodyToProduction(
  antibody: any,
  incident: any,
  state: any,
  logger: any
): Promise<{ success: boolean; error?: string; applicationId?: string }> {
  try {
    const applicationId = `antibody-app-${incident.incidentId}-${Date.now()}`
    
    logger.info('Applying antibody to production configuration', {
      applicationId,
      antibodyId: antibody.antibodyId,
      incidentSignature: incident.signature
    })

    // Parse the antibody strategy code
    const strategyData = JSON.parse(antibody.strategyCode)
    
    // Apply the strategy configuration (similar to patch deployment)
    const configResult = await applyAntibodyConfiguration(
      applicationId,
      strategyData,
      incident,
      state,
      logger
    )

    if (!configResult.success) {
      return { success: false, error: configResult.error }
    }

    // Store antibody application metadata
    const applicationMetadata = {
      applicationId,
      antibodyId: antibody.antibodyId,
      incidentId: incident.incidentId,
      signature: incident.signature,
      appliedConfiguration: configResult.appliedConfiguration,
      source: 'antibody_system',
      appliedAt: new Date().toISOString(),
      confidenceScore: antibody.confidenceScore,
      affectedWorkflowIds: incident.affectedWorkflowIds || []
    }

    await state.set('antibody-applications', applicationId, applicationMetadata)

    logger.info('Antibody application metadata stored', {
      applicationId,
      antibodyId: antibody.antibodyId
    })

    return {
      success: true,
      applicationId
    }

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown antibody application error'
    
    logger.error('Failed to apply antibody to production', {
      antibodyId: antibody.antibodyId,
      error: errorMessage
    })

    return { success: false, error: errorMessage }
  }
}

/**
 * Applies antibody configuration to the production system
 */
async function applyAntibodyConfiguration(
  applicationId: string,
  strategyData: any,
  incident: any,
  state: any,
  logger: any
): Promise<{ success: boolean; error?: string; appliedConfiguration?: any }> {
  try {
    // Determine configuration type from strategy data
    const configurationType = determineConfigurationType(strategyData)
    
    logger.info('Applying antibody configuration', {
      applicationId,
      configurationType,
      incidentSignature: incident.signature
    })

    let appliedConfiguration: any = {}

    switch (configurationType) {
      case 'MODEL_SWAP':
        appliedConfiguration = await applyModelSwapConfiguration(strategyData, incident, state, logger)
        break
        
      case 'TIMEOUT_ADJUSTMENT':
        appliedConfiguration = await applyTimeoutConfiguration(strategyData, incident, state, logger)
        break
        
      case 'RETRY_LOGIC':
        appliedConfiguration = await applyRetryConfiguration(strategyData, incident, state, logger)
        break
        
      case 'FALLBACK_IMPLEMENTATION':
        appliedConfiguration = await applyFallbackConfiguration(strategyData, incident, state, logger)
        break
        
      case 'PARAMETER_TUNING':
        appliedConfiguration = await applyParameterConfiguration(strategyData, incident, state, logger)
        break
        
      default:
        throw new Error(`Unknown configuration type: ${configurationType}`)
    }

    logger.info('Antibody configuration applied successfully', {
      applicationId,
      configurationType,
      appliedConfiguration
    })

    return {
      success: true,
      appliedConfiguration
    }

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown configuration error'
    
    logger.error('Failed to apply antibody configuration', {
      applicationId,
      error: errorMessage
    })

    return { success: false, error: errorMessage }
  }
}

/**
 * Helper functions for applying different types of configurations
 * These mirror the patch deployment functions but are optimized for antibody application
 */

function determineConfigurationType(strategyData: any): string {
  if (strategyData.model && strategyData.provider) {
    return 'MODEL_SWAP'
  } else if (strategyData.timeout !== undefined) {
    return 'TIMEOUT_ADJUSTMENT'
  } else if (strategyData.maxRetries !== undefined) {
    return 'RETRY_LOGIC'
  } else if (strategyData.fallbackModel) {
    return 'FALLBACK_IMPLEMENTATION'
  } else if (strategyData.batchSize !== undefined || strategyData.rateLimit !== undefined) {
    return 'PARAMETER_TUNING'
  } else {
    throw new Error('Unable to determine configuration type from strategy data')
  }
}

async function applyModelSwapConfiguration(strategyData: any, incident: any, state: any, logger: any): Promise<any> {
  const configuration = {
    model: strategyData.model,
    provider: strategyData.provider,
    apiKey: strategyData.apiKey || '${env.API_KEY}',
    maxTokens: strategyData.maxTokens || 4000,
    temperature: strategyData.temperature || 0.7
  }

  const configKey = `antibody-config-${incident.signature}`
  await state.set('step-configurations', configKey, {
    type: 'MODEL_SWAP',
    configuration,
    appliedAt: new Date().toISOString(),
    incidentSignature: incident.signature,
    source: 'antibody_system'
  })

  return configuration
}

async function applyTimeoutConfiguration(strategyData: any, incident: any, state: any, logger: any): Promise<any> {
  const configuration = {
    timeout: strategyData.timeout,
    timeoutUnit: strategyData.timeoutUnit || 'seconds',
    retryOnTimeout: strategyData.retryOnTimeout || false
  }

  const configKey = `antibody-config-${incident.signature}`
  await state.set('step-configurations', configKey, {
    type: 'TIMEOUT_ADJUSTMENT',
    configuration,
    appliedAt: new Date().toISOString(),
    incidentSignature: incident.signature,
    source: 'antibody_system'
  })

  return configuration
}

async function applyRetryConfiguration(strategyData: any, incident: any, state: any, logger: any): Promise<any> {
  const configuration = {
    maxRetries: strategyData.maxRetries,
    retryDelay: strategyData.retryDelay || 1000,
    backoffMultiplier: strategyData.backoffMultiplier || 2,
    maxRetryDelay: strategyData.maxRetryDelay || 30000
  }

  const configKey = `antibody-config-${incident.signature}`
  await state.set('step-configurations', configKey, {
    type: 'RETRY_LOGIC',
    configuration,
    appliedAt: new Date().toISOString(),
    incidentSignature: incident.signature,
    source: 'antibody_system'
  })

  return configuration
}

async function applyFallbackConfiguration(strategyData: any, incident: any, state: any, logger: any): Promise<any> {
  const configuration = {
    fallbackModel: strategyData.fallbackModel,
    fallbackProvider: strategyData.fallbackProvider,
    fallbackTimeout: strategyData.fallbackTimeout || 30000,
    fallbackOnErrors: strategyData.fallbackOnErrors || ['RATE_LIMIT_ERROR', 'TIMEOUT_ERROR']
  }

  const configKey = `antibody-config-${incident.signature}`
  await state.set('step-configurations', configKey, {
    type: 'FALLBACK_IMPLEMENTATION',
    configuration,
    appliedAt: new Date().toISOString(),
    incidentSignature: incident.signature,
    source: 'antibody_system'
  })

  return configuration
}

async function applyParameterConfiguration(strategyData: any, incident: any, state: any, logger: any): Promise<any> {
  const configuration = {
    batchSize: strategyData.batchSize,
    rateLimit: strategyData.rateLimit,
    concurrency: strategyData.concurrency || 1,
    queueSize: strategyData.queueSize || 100
  }

  const configKey = `antibody-config-${incident.signature}`
  await state.set('step-configurations', configKey, {
    type: 'PARAMETER_TUNING',
    configuration,
    appliedAt: new Date().toISOString(),
    incidentSignature: incident.signature,
    source: 'antibody_system'
  })

  return configuration
}

/**
 * Helper function to determine strategy type from antibody strategy code
 */
function determineStrategyType(strategyCode: string): 'MODEL_SWAP' | 'TIMEOUT_ADJUSTMENT' | 'RETRY_LOGIC' | 'FALLBACK_IMPLEMENTATION' | 'PARAMETER_TUNING' {
  try {
    const strategyData = JSON.parse(strategyCode)
    
    if (strategyData.model && strategyData.provider) {
      return 'MODEL_SWAP'
    } else if (strategyData.timeout !== undefined) {
      return 'TIMEOUT_ADJUSTMENT'
    } else if (strategyData.maxRetries !== undefined) {
      return 'RETRY_LOGIC'
    } else if (strategyData.fallbackModel) {
      return 'FALLBACK_IMPLEMENTATION'
    } else {
      return 'PARAMETER_TUNING'
    }
  } catch {
    return 'PARAMETER_TUNING' // Default fallback
  }
}