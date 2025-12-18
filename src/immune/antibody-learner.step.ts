import type { EventConfig } from 'motia'
import { z } from 'zod'
import { AntibodyManager } from '../services/antibody/antibody-manager.js'

export const config: EventConfig = {
  name: 'AntibodyLearner',
  type: 'event',
  flows: ['incident-management'],
  subscribes: ['bulk-resume-completed'],
  emits: ['antibody-learned'],
  description: 'Creates antibodies from successful incident resolutions for future instant healing',
  input: z.object({
    incidentId: z.string(),
    signature: z.string().optional(),
    totalWorkflows: z.number(),
    successfulResumes: z.number(),
    failedResumes: z.number(),
    resumeResults: z.array(z.object({
      workflowId: z.string(),
      status: z.enum(['success', 'failed']),
      snapshotId: z.string().optional(),
      resumedAt: z.string().optional(),
      error: z.string().optional(),
      attemptedAt: z.string().optional()
    })),
    resolutionMethod: z.enum(['patch-deployed', 'antibody-applied']).optional(),
    completedAt: z.string()
  })
}

export const handler = async ({ data, emit, logger, state }: any) => {
  const { incidentId, signature, successfulResumes, totalWorkflows, resolutionMethod } = data
  const failedResumes = totalWorkflows - successfulResumes

  logger.info('Antibody learning process started', {
    incidentId,
    signature,
    successfulResumes,
    totalWorkflows,
    resolutionMethod
  })

  // Only create antibodies for successful patch-deployed resolutions
  // Antibody-applied resolutions already have antibodies
  if (resolutionMethod !== 'patch-deployed') {
    logger.info('Skipping antibody creation - not a patch-deployed resolution', {
      incidentId,
      resolutionMethod
    })
    return
  }

  if (!signature) {
    logger.warn('Cannot create antibody - missing incident signature', { incidentId })
    return
  }

  const antibodyManager = new AntibodyManager(state, logger)
  const learningStartTime = Date.now()

  try {
    // Get incident details
    const incident = await state.get('incidents', signature)
    if (!incident) {
      throw new Error(`Incident not found for signature: ${signature}`)
    }

    // Check if resolution was successful enough to create an antibody
    const successRate = successfulResumes / totalWorkflows
    const minimumSuccessRate = 0.8 // 80% of workflows must resume successfully

    if (successRate < minimumSuccessRate) {
      logger.info('Resolution success rate too low for antibody creation', {
        incidentId,
        successRate,
        minimumSuccessRate,
        successfulResumes,
        totalWorkflows
      })
      return
    }

    // Get the deployed patch details
    const deployedPatch = await getDeployedPatchForIncident(incident, state, logger)
    if (!deployedPatch) {
      logger.warn('No deployed patch found for incident - cannot create antibody', {
        incidentId,
        signature
      })
      return
    }

    // Calculate recovery time from incident detection to resolution
    const detectedAt = new Date(incident.detectedAt).getTime()
    const resolvedAt = new Date(incident.resolvedAt || new Date()).getTime()
    const recoveryTimeMs = resolvedAt - detectedAt

    // Create repair strategy object from deployed patch
    const repairStrategy = {
      strategyId: deployedPatch.strategyId,
      incidentId: incident.incidentId,
      type: deployedPatch.patchType,
      description: `Learned strategy for ${incident.errorType} incidents`,
      patchCode: JSON.stringify(deployedPatch.appliedConfiguration),
      generationMethod: 'immune_system_learned' as const,
      confidence: calculateInitialConfidence(successRate, recoveryTimeMs),
      createdAt: new Date().toISOString()
    }

    // Store the antibody (Requirement 7.1)
    const antibody = await antibodyManager.storeAntibody(
      signature,
      repairStrategy,
      recoveryTimeMs,
      repairStrategy.confidence
    )

    const learningDuration = Date.now() - learningStartTime

    // Update incident with antibody information
    incident.learnedAntibodyId = antibody.antibodyId
    incident.antibodyCreatedAt = new Date().toISOString()
    incident.learningDurationMs = learningDuration
    await state.set('incidents', signature, incident)

    logger.info('Antibody created successfully from incident resolution', {
      incidentId,
      signature,
      antibodyId: antibody.antibodyId,
      confidenceScore: antibody.confidenceScore,
      recoveryTimeMs,
      successRate,
      learningDurationMs: learningDuration
    })

    // Emit ANTIBODY_LEARNED event for monitoring and metrics
    await emit({
      topic: 'antibody-learned',
      data: {
        incidentId,
        signature,
        antibodyId: antibody.antibodyId,
        learnedAt: new Date().toISOString(),
        learningDurationMs: learningDuration,
        antibodyDetails: {
          confidenceScore: antibody.confidenceScore,
          recoveryTimeMs: antibody.avgRecoveryTimeMs,
          strategyType: repairStrategy.type,
          successRate: successRate
        },
        incidentMetrics: {
          totalWorkflows,
          successfulResumes,
          failedResumes,
          overallSuccessRate: successRate
        }
      }
    })

    logger.info('ANTIBODY_LEARNED event emitted', {
      incidentId,
      antibodyId: antibody.antibodyId
    })

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown antibody learning error'
    const learningDuration = Date.now() - learningStartTime
    
    logger.error('Antibody learning failed', {
      incidentId,
      signature,
      error: errorMessage,
      stack: error instanceof Error ? error.stack : undefined,
      learningDurationMs: learningDuration
    })

    // Update incident to indicate learning failure
    const incident = await state.get('incidents', signature)
    if (incident) {
      incident.antibodyLearningFailed = true
      incident.antibodyLearningError = errorMessage
      incident.antibodyLearningFailedAt = new Date().toISOString()
      await state.set('incidents', signature, incident)
    }

    // Don't throw - learning failure shouldn't break the system
    logger.info('Continuing despite antibody learning failure', {
      incidentId,
      reason: errorMessage
    })
  }
}

/**
 * Retrieves the deployed patch information for an incident
 */
async function getDeployedPatchForIncident(
  incident: any,
  state: any,
  logger: any
): Promise<any | null> {
  try {
    if (!incident.deployedStrategyId) {
      logger.warn('No deployed strategy ID found in incident', {
        incidentId: incident.incidentId
      })
      return null
    }

    // Look for deployed patch metadata
    // In a real implementation, we'd query by incident ID or strategy ID
    // For now, we'll construct the expected patch ID pattern
    const expectedPatchId = `patch-${incident.incidentId}`
    
    // Try to find the deployed patch by searching state
    const deployedPatch = await findDeployedPatchByIncident(incident, state, logger)
    
    if (!deployedPatch) {
      logger.warn('Deployed patch metadata not found', {
        incidentId: incident.incidentId,
        deployedStrategyId: incident.deployedStrategyId
      })
      return null
    }

    return deployedPatch

  } catch (error) {
    logger.error('Failed to retrieve deployed patch for incident', {
      incidentId: incident.incidentId,
      error: error instanceof Error ? error.message : 'Unknown error'
    })
    return null
  }
}

/**
 * Searches for deployed patch by incident details
 */
async function findDeployedPatchByIncident(
  incident: any,
  state: any,
  logger: any
): Promise<any | null> {
  try {
    // In a real implementation, this would efficiently query the deployed-patches state group
    // For now, we'll simulate finding the patch by constructing expected data
    
    // Try to get step configuration that was applied
    const configKey = `step-config-${incident.signature}`
    const stepConfig = await state.get('step-configurations', configKey)
    
    if (stepConfig) {
      return {
        strategyId: incident.deployedStrategyId,
        patchType: stepConfig.type,
        appliedConfiguration: stepConfig.configuration,
        appliedAt: stepConfig.appliedAt,
        incidentSignature: incident.signature
      }
    }

    logger.warn('No step configuration found for incident', {
      incidentId: incident.incidentId,
      configKey
    })
    
    return null

  } catch (error) {
    logger.error('Failed to find deployed patch by incident', {
      incidentId: incident.incidentId,
      error: error instanceof Error ? error.message : 'Unknown error'
    })
    return null
  }
}

/**
 * Calculates initial confidence score for a new antibody
 * Based on resolution success rate and recovery time
 */
function calculateInitialConfidence(successRate: number, recoveryTimeMs: number): number {
  // Base confidence from success rate (0.7 to 0.9 range)
  let confidence = 0.7 + (successRate * 0.2)
  
  // Adjust based on recovery time
  // Faster recovery (< 5 minutes) gets bonus
  // Slower recovery (> 30 minutes) gets penalty
  const recoveryMinutes = recoveryTimeMs / (1000 * 60)
  
  if (recoveryMinutes < 5) {
    confidence += 0.05 // Fast recovery bonus
  } else if (recoveryMinutes > 30) {
    confidence -= 0.05 // Slow recovery penalty
  }
  
  // Ensure confidence stays within reasonable bounds for new antibodies
  return Math.max(0.75, Math.min(0.90, confidence))
}