import type { EventConfig } from 'motia'
import { z } from 'zod'
import { CostTracker } from './cost-tracker.js'

export const config: EventConfig = {
  name: 'CostIntegration',
  type: 'event',
  subscribes: ['bulk-resume-completed', 'budget-exceeded', 'antibody-applied', 'patch-deployed'],
  emits: ['cost-metrics-updated'],
  description: 'Integrates cost tracking across all incident resolution and budget enforcement events',
  input: z.union([
    // Bulk resume completed event
    z.object({
      eventType: z.literal('bulk-resume-completed'),
      incidentId: z.string(),
      signature: z.string().optional(),
      totalWorkflows: z.number(),
      successfulResumes: z.number(),
      failedResumes: z.number(),
      resolutionMethod: z.enum(['patch-deployed', 'antibody-applied']).optional(),
      completedAt: z.string()
    }),
    // Budget exceeded event
    z.object({
      eventType: z.literal('budget-exceeded'),
      workflowId: z.string(),
      preventedCost: z.number(),
      budgetType: z.enum(['workflow', 'workflow-type', 'tenant']),
      estimatedCost: z.number(),
      remainingBudget: z.number(),
      modelType: z.string().optional(),
      stepName: z.string().optional(),
      workflowType: z.string().optional()
    }),
    // Antibody applied event
    z.object({
      eventType: z.literal('antibody-applied'),
      incidentId: z.string(),
      signature: z.string(),
      antibodyId: z.string(),
      affectedWorkflowIds: z.array(z.string()),
      applicationDurationMs: z.number(),
      appliedAt: z.string()
    }),
    // Patch deployed event
    z.object({
      eventType: z.literal('patch-deployed'),
      incidentId: z.string(),
      signature: z.string(),
      strategyId: z.string(),
      patchId: z.string(),
      affectedWorkflowIds: z.array(z.string()),
      deploymentDurationMs: z.number(),
      deployedAt: z.string(),
      patchDetails: z.object({
        type: z.string(),
        configuration: z.any(),
        source: z.string()
      })
    })
  ])
}

export const handler = async ({ data, emit, logger, state }: any) => {
  const costTracker = new CostTracker(state, logger)

  logger.info('Cost integration processing event', {
    eventType: data.eventType || 'unknown',
    timestamp: new Date().toISOString()
  })

  try {
    switch (data.eventType) {
      case 'bulk-resume-completed':
        await handleBulkResumeCompleted(data, costTracker, state, logger)
        break
        
      case 'budget-exceeded':
        await handleBudgetExceeded(data, costTracker, logger)
        break
        
      case 'antibody-applied':
        await handleAntibodyApplied(data, costTracker, state, logger)
        break
        
      case 'patch-deployed':
        await handlePatchDeployed(data, costTracker, state, logger)
        break
        
      default:
        // Try to infer event type from data structure
        await handleInferredEvent(data, costTracker, state, logger)
    }

    // Get updated cost metrics
    const updatedMetrics = await costTracker.getCostMetrics()

    // Emit cost metrics updated event
    await emit({
      topic: 'cost-metrics-updated',
      data: {
        metrics: updatedMetrics,
        updatedAt: new Date().toISOString(),
        triggerEvent: data.eventType || 'inferred'
      }
    })

    logger.info('Cost metrics updated successfully', {
      eventType: data.eventType,
      totalSavings: updatedMetrics.totalSavings,
      reactiveSavings: updatedMetrics.costSaved.total,
      proactiveSavings: updatedMetrics.costPrevented.total
    })

  } catch (error) {
    logger.error('Cost integration failed', {
      eventType: data.eventType,
      error: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? error.stack : undefined
    })

    // Don't throw - cost tracking failure shouldn't break the system
  }
}

/**
 * Handles bulk resume completed events to calculate cost saved
 */
async function handleBulkResumeCompleted(
  data: any,
  costTracker: CostTracker,
  state: any,
  logger: any
): Promise<void> {
  if (!data.signature || !data.incidentId) {
    logger.warn('Cannot calculate cost saved - missing incident information', {
      incidentId: data.incidentId,
      signature: data.signature
    })
    return
  }

  try {
    // Get incident details
    const incident = await state.get('incidents', data.signature)
    if (!incident) {
      logger.warn('Incident not found for cost calculation', {
        signature: data.signature
      })
      return
    }

    // Calculate resolution duration
    const detectedAt = new Date(incident.detectedAt).getTime()
    const completedAt = new Date(data.completedAt).getTime()
    const resolutionDurationMs = completedAt - detectedAt

    // Get affected workflows
    const affectedWorkflows = incident.affectedWorkflowIds || []

    // Calculate cost saved from incident resolution
    const costCalculation = await costTracker.calculateIncidentCostSaved(
      incident,
      resolutionDurationMs,
      affectedWorkflows
    )

    logger.info('Incident cost saved calculated', {
      incidentId: data.incidentId,
      costSaved: costCalculation.costSaved,
      affectedWorkflows: affectedWorkflows.length,
      resolutionDurationMs
    })

    // Update cost estimates for resumed workflows if new strategy was deployed
    if (data.resolutionMethod === 'patch-deployed') {
      const deployedPatch = await state.get('deployed-patches', `patch-${data.incidentId}`)
      if (deployedPatch) {
        await costTracker.updateCostEstimatesForResumedWorkflows(
          affectedWorkflows,
          deployedPatch.patchType,
          deployedPatch.appliedConfiguration
        )
      }
    }

  } catch (error) {
    logger.error('Failed to handle bulk resume completed for cost tracking', {
      incidentId: data.incidentId,
      error: error instanceof Error ? error.message : 'Unknown error'
    })
  }
}

/**
 * Handles budget exceeded events to record cost prevented
 */
async function handleBudgetExceeded(
  data: any,
  costTracker: CostTracker,
  logger: any
): Promise<void> {
  try {
    await costTracker.recordBudgetPrevention(
      data.workflowId,
      data.preventedCost,
      data.budgetType,
      data.estimatedCost,
      data.remainingBudget,
      {
        modelType: data.modelType,
        stepName: data.stepName,
        workflowType: data.workflowType
      }
    )

    logger.info('Budget prevention recorded', {
      workflowId: data.workflowId,
      preventedCost: data.preventedCost,
      budgetType: data.budgetType
    })

  } catch (error) {
    logger.error('Failed to handle budget exceeded for cost tracking', {
      workflowId: data.workflowId,
      error: error instanceof Error ? error.message : 'Unknown error'
    })
  }
}

/**
 * Handles antibody applied events for cost tracking
 */
async function handleAntibodyApplied(
  data: any,
  costTracker: CostTracker,
  state: any,
  logger: any
): Promise<void> {
  try {
    // Get incident details
    const incident = await state.get('incidents', data.signature)
    if (!incident) {
      logger.warn('Incident not found for antibody cost calculation', {
        signature: data.signature
      })
      return
    }

    // Calculate cost saved from instant antibody application
    const costCalculation = await costTracker.calculateIncidentCostSaved(
      incident,
      data.applicationDurationMs,
      data.affectedWorkflowIds
    )

    // Antibody applications typically have higher savings due to instant resolution
    const antibodyBonus = costCalculation.costSaved * 0.2 // 20% bonus for instant healing
    const totalCostSaved = costCalculation.costSaved + antibodyBonus

    logger.info('Antibody application cost saved calculated', {
      incidentId: data.incidentId,
      antibodyId: data.antibodyId,
      baseCostSaved: costCalculation.costSaved,
      antibodyBonus,
      totalCostSaved,
      applicationDurationMs: data.applicationDurationMs
    })

  } catch (error) {
    logger.error('Failed to handle antibody applied for cost tracking', {
      incidentId: data.incidentId,
      antibodyId: data.antibodyId,
      error: error instanceof Error ? error.message : 'Unknown error'
    })
  }
}

/**
 * Handles patch deployed events for cost tracking
 */
async function handlePatchDeployed(
  data: any,
  costTracker: CostTracker,
  state: any,
  logger: any
): Promise<void> {
  try {
    // Update cost estimates for workflows that will be resumed with new configuration
    const updateResult = await costTracker.updateCostEstimatesForResumedWorkflows(
      data.affectedWorkflowIds,
      data.patchDetails.type,
      data.patchDetails.configuration
    )

    logger.info('Cost estimates updated for patch deployment', {
      incidentId: data.incidentId,
      patchId: data.patchId,
      updatedWorkflows: updateResult.updatedWorkflows,
      estimatedSavings: updateResult.estimatedSavings,
      strategyType: data.patchDetails.type
    })

  } catch (error) {
    logger.error('Failed to handle patch deployed for cost tracking', {
      incidentId: data.incidentId,
      patchId: data.patchId,
      error: error instanceof Error ? error.message : 'Unknown error'
    })
  }
}

/**
 * Handles events where type needs to be inferred from structure
 */
async function handleInferredEvent(
  data: any,
  costTracker: CostTracker,
  state: any,
  logger: any
): Promise<void> {
  // Try to infer event type from data structure
  if (data.incidentId && data.totalWorkflows && data.successfulResumes !== undefined) {
    data.eventType = 'bulk-resume-completed'
    await handleBulkResumeCompleted(data, costTracker, state, logger)
  } else if (data.workflowId && data.preventedCost !== undefined && data.budgetType) {
    data.eventType = 'budget-exceeded'
    await handleBudgetExceeded(data, costTracker, logger)
  } else if (data.antibodyId && data.affectedWorkflowIds) {
    data.eventType = 'antibody-applied'
    await handleAntibodyApplied(data, costTracker, state, logger)
  } else if (data.patchId && data.patchDetails) {
    data.eventType = 'patch-deployed'
    await handlePatchDeployed(data, costTracker, state, logger)
  } else {
    logger.warn('Could not infer event type for cost tracking', {
      availableFields: Object.keys(data)
    })
  }
}