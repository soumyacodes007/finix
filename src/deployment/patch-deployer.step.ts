import type { EventConfig } from 'motia'
import { z } from 'zod'

export const config: EventConfig = {
  name: 'PatchDeployer',
  type: 'event',
  flows: ['incident-management'],
  subscribes: ['winner-selected'],
  emits: ['patch-deployed', 'escalate-to-human'],
  description: 'Deploys winning repair strategy patches to production step configurations',
  input: z.object({
    incidentId: z.string(),
    signature: z.string(),
    winningStrategy: z.object({
      strategyId: z.string(),
      patchCode: z.string(),
      fitnessScore: z.number(),
      status: z.enum(['SUCCESS', 'FAILED', 'TIMEOUT']),
      durationMs: z.number(),
      costIncurred: z.number()
    }),
    allResults: z.array(z.object({
      sandboxId: z.string(),
      strategyId: z.string(),
      status: z.enum(['SUCCESS', 'FAILED', 'TIMEOUT']),
      durationMs: z.number(),
      costIncurred: z.number(),
      fitnessScore: z.number(),
      errorMessage: z.string().optional(),
      completedAt: z.string()
    })),
    racingDurationMs: z.number(),
    selectedAt: z.string()
  })
}

export const handler = async ({ data, emit, logger, state }: any) => {
  const { incidentId, signature, winningStrategy } = data

  logger.info('Patch deployment started', {
    incidentId,
    signature,
    strategyId: winningStrategy.strategyId,
    fitnessScore: winningStrategy.fitnessScore
  })

  const deploymentStartTime = Date.now()
  let rollbackRequired = false
  let deploymentResult: any = null

  try {
    // Validate winning strategy status (Requirement 6.4)
    if (winningStrategy.status !== 'SUCCESS') {
      throw new Error(`Cannot deploy failed strategy with status: ${winningStrategy.status}`)
    }

    // Get incident details to find affected workflows
    const incident = await state.get('incidents', signature)
    if (!incident) {
      throw new Error(`Incident not found for signature: ${signature}`)
    }

    // Validate deployment prerequisites
    const validationResult = await validateDeploymentPrerequisites(
      winningStrategy,
      incident,
      logger
    )

    if (!validationResult.valid) {
      throw new Error(`Deployment validation failed: ${validationResult.error}`)
    }

    logger.info('Deploying patch to production', {
      incidentId,
      strategyId: winningStrategy.strategyId,
      affectedWorkflows: incident.affectedWorkflowIds?.length || 0
    })

    // Apply the winning strategy patch to production step configuration (Requirement 6.1, 6.2)
    deploymentResult = await deployPatchToProduction(
      winningStrategy,
      incident,
      state,
      logger
    )

    if (!deploymentResult.success) {
      rollbackRequired = true
      throw new Error(`Patch deployment failed: ${deploymentResult.error}`)
    }

    const deploymentDuration = Date.now() - deploymentStartTime

    // Update incident status to DEPLOYED
    incident.status = 'DEPLOYED'
    incident.deployedAt = new Date().toISOString()
    incident.deployedStrategyId = winningStrategy.strategyId
    incident.deploymentDurationMs = deploymentDuration
    await state.set('incidents', signature, incident)

    logger.info('Patch deployed successfully', {
      incidentId,
      strategyId: winningStrategy.strategyId,
      deploymentDurationMs: deploymentDuration,
      patchId: deploymentResult.patchId
    })

    // Create deployment audit trail
    await createDeploymentAuditTrail(
      deploymentResult,
      winningStrategy,
      incident,
      deploymentDuration,
      state,
      logger
    )

    // Emit PATCH_DEPLOYED event (Requirement 6.3)
    await emit({
      topic: 'patch-deployed',
      data: {
        incidentId,
        signature,
        strategyId: winningStrategy.strategyId,
        patchId: deploymentResult.patchId,
        affectedWorkflowIds: incident.affectedWorkflowIds || [],
        deploymentDurationMs: deploymentDuration,
        deployedAt: new Date().toISOString(),
        patchDetails: {
          type: deploymentResult.patchType,
          configuration: deploymentResult.appliedConfiguration,
          source: 'immune_system_generated'
        }
      }
    })

    logger.info('PATCH_DEPLOYED event emitted - triggering bulk resume', {
      incidentId,
      strategyId: winningStrategy.strategyId,
      patchId: deploymentResult.patchId,
      affectedWorkflows: incident.affectedWorkflowIds?.length || 0
    })

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown deployment error'
    const deploymentDuration = Date.now() - deploymentStartTime
    
    logger.error('Patch deployment failed', {
      incidentId,
      strategyId: winningStrategy.strategyId,
      error: errorMessage,
      stack: error instanceof Error ? error.stack : undefined,
      deploymentDurationMs: deploymentDuration,
      rollbackRequired
    })

    // Perform rollback if deployment partially succeeded (Requirement 6.5)
    if (rollbackRequired && deploymentResult?.patchId) {
      try {
        await performDeploymentRollback(
          deploymentResult.patchId,
          signature,
          state,
          logger
        )
        
        logger.info('Deployment rollback completed', {
          incidentId,
          patchId: deploymentResult.patchId
        })
      } catch (rollbackError) {
        logger.error('Deployment rollback failed', {
          incidentId,
          patchId: deploymentResult.patchId,
          rollbackError: rollbackError instanceof Error ? rollbackError.message : 'Unknown rollback error'
        })
      }
    }

    // Update incident status to indicate deployment failure
    const incident = await state.get('incidents', signature)
    if (incident) {
      incident.status = 'ESCALATED'
      incident.escalationReason = 'Patch deployment failed'
      incident.escalationDetails = errorMessage
      incident.deploymentFailedAt = new Date().toISOString()
      incident.rollbackAttempted = rollbackRequired
      await state.set('incidents', signature, incident)
    }

    // Escalate to human intervention (Requirement 6.4)
    await emit({
      topic: 'escalate-to-human',
      data: {
        incidentId,
        signature,
        reason: 'Patch deployment failed',
        error: errorMessage,
        phase: 'deployment',
        escalatedAt: new Date().toISOString(),
        context: {
          strategyId: winningStrategy.strategyId,
          fitnessScore: winningStrategy.fitnessScore,
          deploymentDurationMs: deploymentDuration,
          patchCode: winningStrategy.patchCode,
          rollbackAttempted: rollbackRequired,
          patchId: deploymentResult?.patchId
        }
      }
    })

    logger.info('Escalated to human intervention due to deployment failure', {
      incidentId,
      strategyId: winningStrategy.strategyId,
      reason: errorMessage,
      rollbackAttempted: rollbackRequired
    })

    // Don't throw - let the system continue with other incidents
  }
}

/**
 * Deploys a repair strategy patch to the production step configuration
 * Implements Requirements 6.1, 6.2: Apply strategy patch and mark as immune_system_generated
 */
async function deployPatchToProduction(
  winningStrategy: any,
  incident: any,
  state: any,
  logger: any
): Promise<{ success: boolean; error?: string; patchId?: string; patchType?: string; appliedConfiguration?: any }> {
  try {
    const patchId = `patch-${incident.incidentId}-${Date.now()}`
    
    logger.info('Applying patch to production configuration', {
      patchId,
      strategyId: winningStrategy.strategyId,
      incidentSignature: incident.signature
    })

    // Parse the patch code
    const patchData = JSON.parse(winningStrategy.patchCode)
    
    // Apply patch based on strategy type
    const deploymentResult = await applyStrategyPatch(
      patchId,
      patchData,
      incident,
      state,
      logger
    )

    if (!deploymentResult.success) {
      return { success: false, error: deploymentResult.error }
    }

    // Store patch metadata with immune_system_generated marker (Requirement 6.2)
    const patchMetadata = {
      patchId,
      incidentId: incident.incidentId,
      signature: incident.signature,
      strategyId: winningStrategy.strategyId,
      patchType: deploymentResult.patchType,
      appliedConfiguration: deploymentResult.appliedConfiguration,
      source: 'immune_system_generated', // Requirement 6.2
      deployedAt: new Date().toISOString(),
      fitnessScore: winningStrategy.fitnessScore,
      affectedWorkflowIds: incident.affectedWorkflowIds || []
    }

    await state.set('deployed-patches', patchId, patchMetadata)

    logger.info('Patch metadata stored', {
      patchId,
      strategyId: winningStrategy.strategyId,
      patchType: deploymentResult.patchType
    })

    return {
      success: true,
      patchId,
      patchType: deploymentResult.patchType,
      appliedConfiguration: deploymentResult.appliedConfiguration
    }

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown patch application error'
    
    logger.error('Failed to apply patch to production', {
      strategyId: winningStrategy.strategyId,
      error: errorMessage
    })

    return { success: false, error: errorMessage }
  }
}

/**
 * Applies a specific strategy patch to the production configuration
 */
async function applyStrategyPatch(
  patchId: string,
  patchData: any,
  incident: any,
  state: any,
  logger: any
): Promise<{ success: boolean; error?: string; patchType?: string; appliedConfiguration?: any }> {
  try {
    // Determine patch type from the patch data structure
    const patchType = determinePatchType(patchData)
    
    logger.info('Applying strategy patch', {
      patchId,
      patchType,
      incidentSignature: incident.signature
    })

    let appliedConfiguration: any = {}

    switch (patchType) {
      case 'MODEL_SWAP':
        appliedConfiguration = await applyModelSwapPatch(patchData, incident, state, logger)
        break
        
      case 'TIMEOUT_ADJUSTMENT':
        appliedConfiguration = await applyTimeoutPatch(patchData, incident, state, logger)
        break
        
      case 'RETRY_LOGIC':
        appliedConfiguration = await applyRetryPatch(patchData, incident, state, logger)
        break
        
      case 'FALLBACK_IMPLEMENTATION':
        appliedConfiguration = await applyFallbackPatch(patchData, incident, state, logger)
        break
        
      case 'PARAMETER_TUNING':
        appliedConfiguration = await applyParameterPatch(patchData, incident, state, logger)
        break
        
      default:
        throw new Error(`Unknown patch type: ${patchType}`)
    }

    logger.info('Strategy patch applied successfully', {
      patchId,
      patchType,
      appliedConfiguration
    })

    return {
      success: true,
      patchType,
      appliedConfiguration
    }

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown patch application error'
    
    logger.error('Failed to apply strategy patch', {
      patchId,
      error: errorMessage
    })

    return { success: false, error: errorMessage }
  }
}

/**
 * Determines the patch type from patch data structure
 */
function determinePatchType(patchData: any): string {
  if (patchData.model && patchData.provider) {
    return 'MODEL_SWAP'
  } else if (patchData.timeout !== undefined) {
    return 'TIMEOUT_ADJUSTMENT'
  } else if (patchData.maxRetries !== undefined) {
    return 'RETRY_LOGIC'
  } else if (patchData.fallbackModel) {
    return 'FALLBACK_IMPLEMENTATION'
  } else if (patchData.batchSize !== undefined || patchData.rateLimit !== undefined) {
    return 'PARAMETER_TUNING'
  } else {
    throw new Error('Unable to determine patch type from patch data')
  }
}

/**
 * Applies a model swap patch to the step configuration
 */
async function applyModelSwapPatch(
  patchData: any,
  incident: any,
  state: any,
  logger: any
): Promise<any> {
  const configuration = {
    model: patchData.model,
    provider: patchData.provider,
    apiKey: patchData.apiKey || '${env.API_KEY}', // Use environment variable
    maxTokens: patchData.maxTokens || 4000,
    temperature: patchData.temperature || 0.7
  }

  // In a real implementation, this would update the step configuration in the database
  // For now, we'll store the configuration change in state management
  const configKey = `step-config-${incident.signature}`
  await state.set('step-configurations', configKey, {
    type: 'MODEL_SWAP',
    configuration,
    appliedAt: new Date().toISOString(),
    incidentSignature: incident.signature
  })

  logger.info('Model swap configuration applied', {
    model: configuration.model,
    provider: configuration.provider,
    incidentSignature: incident.signature
  })

  return configuration
}

/**
 * Applies a timeout adjustment patch to the step configuration
 */
async function applyTimeoutPatch(
  patchData: any,
  incident: any,
  state: any,
  logger: any
): Promise<any> {
  const configuration = {
    timeout: patchData.timeout,
    timeoutUnit: patchData.timeoutUnit || 'seconds',
    retryOnTimeout: patchData.retryOnTimeout || false
  }

  const configKey = `step-config-${incident.signature}`
  await state.set('step-configurations', configKey, {
    type: 'TIMEOUT_ADJUSTMENT',
    configuration,
    appliedAt: new Date().toISOString(),
    incidentSignature: incident.signature
  })

  logger.info('Timeout configuration applied', {
    timeout: configuration.timeout,
    timeoutUnit: configuration.timeoutUnit,
    incidentSignature: incident.signature
  })

  return configuration
}

/**
 * Applies a retry logic patch to the step configuration
 */
async function applyRetryPatch(
  patchData: any,
  incident: any,
  state: any,
  logger: any
): Promise<any> {
  const configuration = {
    maxRetries: patchData.maxRetries,
    retryDelay: patchData.retryDelay || 1000,
    backoffMultiplier: patchData.backoffMultiplier || 2,
    maxRetryDelay: patchData.maxRetryDelay || 30000
  }

  const configKey = `step-config-${incident.signature}`
  await state.set('step-configurations', configKey, {
    type: 'RETRY_LOGIC',
    configuration,
    appliedAt: new Date().toISOString(),
    incidentSignature: incident.signature
  })

  logger.info('Retry logic configuration applied', {
    maxRetries: configuration.maxRetries,
    retryDelay: configuration.retryDelay,
    incidentSignature: incident.signature
  })

  return configuration
}

/**
 * Applies a fallback implementation patch to the step configuration
 */
async function applyFallbackPatch(
  patchData: any,
  incident: any,
  state: any,
  logger: any
): Promise<any> {
  const configuration = {
    fallbackModel: patchData.fallbackModel,
    fallbackProvider: patchData.fallbackProvider,
    fallbackTimeout: patchData.fallbackTimeout || 30000,
    fallbackOnErrors: patchData.fallbackOnErrors || ['RATE_LIMIT_ERROR', 'TIMEOUT_ERROR']
  }

  const configKey = `step-config-${incident.signature}`
  await state.set('step-configurations', configKey, {
    type: 'FALLBACK_IMPLEMENTATION',
    configuration,
    appliedAt: new Date().toISOString(),
    incidentSignature: incident.signature
  })

  logger.info('Fallback configuration applied', {
    fallbackModel: configuration.fallbackModel,
    fallbackProvider: configuration.fallbackProvider,
    incidentSignature: incident.signature
  })

  return configuration
}

/**
 * Applies a parameter tuning patch to the step configuration
 */
async function applyParameterPatch(
  patchData: any,
  incident: any,
  state: any,
  logger: any
): Promise<any> {
  const configuration = {
    batchSize: patchData.batchSize,
    rateLimit: patchData.rateLimit,
    concurrency: patchData.concurrency || 1,
    queueSize: patchData.queueSize || 100
  }

  const configKey = `step-config-${incident.signature}`
  await state.set('step-configurations', configKey, {
    type: 'PARAMETER_TUNING',
    configuration,
    appliedAt: new Date().toISOString(),
    incidentSignature: incident.signature
  })

  logger.info('Parameter tuning configuration applied', {
    batchSize: configuration.batchSize,
    rateLimit: configuration.rateLimit,
    incidentSignature: incident.signature
  })

  return configuration
}

/**
 * Performs rollback of a partially deployed patch
 * Implements Requirement 6.5: Handle deployment failures with rollback
 */
async function performDeploymentRollback(
  patchId: string,
  signature: string,
  state: any,
  logger: any
): Promise<void> {
  try {
    logger.info('Starting deployment rollback', { patchId, signature })

    // Remove deployed patch metadata
    await state.delete('deployed-patches', patchId)
    
    // Remove step configuration changes
    const configKey = `step-config-${signature}`
    await state.delete('step-configurations', configKey)
    
    // Store rollback metadata for audit trail
    const rollbackMetadata = {
      patchId,
      signature,
      rolledBackAt: new Date().toISOString(),
      reason: 'Deployment failure',
      rollbackMethod: 'automatic'
    }
    
    await state.set('rollback-history', `rollback-${patchId}`, rollbackMetadata)
    
    logger.info('Deployment rollback completed successfully', {
      patchId,
      signature
    })

  } catch (error) {
    logger.error('Deployment rollback failed', {
      patchId,
      signature,
      error: error instanceof Error ? error.message : 'Unknown rollback error'
    })
    throw error
  }
}

/**
 * Validates patch deployment prerequisites
 * Ensures all conditions are met before attempting deployment
 */
async function validateDeploymentPrerequisites(
  winningStrategy: any,
  incident: any,
  logger: any
): Promise<{ valid: boolean; error?: string }> {
  try {
    // Validate strategy status
    if (winningStrategy.status !== 'SUCCESS') {
      return {
        valid: false,
        error: `Strategy status is ${winningStrategy.status}, expected SUCCESS`
      }
    }

    // Validate fitness score threshold
    if (winningStrategy.fitnessScore <= 0) {
      return {
        valid: false,
        error: `Strategy fitness score ${winningStrategy.fitnessScore} is too low for deployment`
      }
    }

    // Validate patch code format
    try {
      JSON.parse(winningStrategy.patchCode)
    } catch (parseError) {
      return {
        valid: false,
        error: 'Strategy patch code is not valid JSON'
      }
    }

    // Validate incident has affected workflows
    if (!incident.affectedWorkflowIds || incident.affectedWorkflowIds.length === 0) {
      return {
        valid: false,
        error: 'No affected workflows found for incident'
      }
    }

    logger.info('Deployment prerequisites validated successfully', {
      strategyId: winningStrategy.strategyId,
      fitnessScore: winningStrategy.fitnessScore,
      affectedWorkflows: incident.affectedWorkflowIds.length
    })

    return { valid: true }

  } catch (error) {
    return {
      valid: false,
      error: error instanceof Error ? error.message : 'Unknown validation error'
    }
  }
}

/**
 * Creates deployment audit trail entry
 * Records all deployment details for compliance and debugging
 */
async function createDeploymentAuditTrail(
  deploymentResult: any,
  winningStrategy: any,
  incident: any,
  deploymentDuration: number,
  state: any,
  logger: any
): Promise<void> {
  try {
    const auditEntry = {
      auditId: `audit-${deploymentResult.patchId}`,
      incidentId: incident.incidentId,
      signature: incident.signature,
      strategyId: winningStrategy.strategyId,
      patchId: deploymentResult.patchId,
      deploymentDetails: {
        patchType: deploymentResult.patchType,
        appliedConfiguration: deploymentResult.appliedConfiguration,
        fitnessScore: winningStrategy.fitnessScore,
        deploymentDurationMs: deploymentDuration,
        affectedWorkflows: incident.affectedWorkflowIds?.length || 0
      },
      timeline: {
        deploymentStarted: new Date(Date.now() - deploymentDuration).toISOString(),
        deploymentCompleted: new Date().toISOString()
      },
      metadata: {
        source: 'immune_system_generated',
        automatedDeployment: true,
        humanApprovalRequired: false
      }
    }

    await state.set('deployment-audit', auditEntry.auditId, auditEntry)

    logger.info('Deployment audit trail created', {
      auditId: auditEntry.auditId,
      patchId: deploymentResult.patchId
    })

  } catch (error) {
    logger.error('Failed to create deployment audit trail', {
      patchId: deploymentResult.patchId,
      error: error instanceof Error ? error.message : 'Unknown audit error'
    })
    // Don't throw - audit failure shouldn't block deployment
  }
}