import type { ApiRouteConfig } from 'motia'
import { z } from 'zod'

/**
 * API endpoint for manually resuming paused workflows
 * Provides manual workflow control capabilities
 * Requirements: 3.1, 3.4
 */
export const config: ApiRouteConfig = {
  name: 'ResumeWorkflow',
  type: 'api',
  method: 'POST',
  path: '/workflows/:workflowId/resume',
  description: 'Manually resume a paused workflow from snapshot or current state',
  emits: ['workflow-resumed'],

  bodySchema: z.object({
    reason: z.string().min(1).max(500),
    resumeFromSnapshot: z.boolean().default(true),
    snapshotId: z.string().optional(),
    configurationUpdates: z.object({
      modelType: z.enum(['gpt-4', 'gpt-3.5-turbo', 'claude-sonnet', 'claude-haiku']).optional(),
      maxTokens: z.number().min(1).max(32000).optional(),
      temperature: z.number().min(0).max(2).optional(),
      timeout: z.number().min(1000).max(300000).optional(),
      budgetIncrease: z.number().min(0).optional()
    }).optional(),
    metadata: z.record(z.string(), z.string()).optional()
  }),
  responseSchema: {
    200: z.object({
      workflowId: z.string(),
      status: z.enum(['RUNNING', 'STARTING']),
      resumedAt: z.string(),
      reason: z.string(),
      resumedFromSnapshot: z.boolean(),
      snapshotId: z.string().optional(),
      previousStatus: z.string(),
      configurationUpdated: z.boolean(),
      estimatedCostIncrease: z.number().optional()
    }),
    404: z.object({ error: z.string() }),
    409: z.object({ error: z.string(), currentStatus: z.string() }),
    500: z.object({ error: z.string() })
  }
}

export const handler = async (req: any, { logger, state, emit }: any) => {
  const { workflowId } = req.pathParams || req.params || {}
  const { reason, resumeFromSnapshot, snapshotId, configurationUpdates, metadata } = req.body

  logger.info('Workflow resume requested', {
    workflowId,
    reason,
    resumeFromSnapshot,
    snapshotId,
    hasConfigUpdates: !!configurationUpdates
  })

  try {
    // Get current workflow
    const workflow = await state.get('workflows', workflowId)
    if (!workflow) {
      return {
        status: 404,
        body: {
          error: `Workflow not found: ${workflowId}`
        }
      }
    }

    // Check if workflow can be resumed
    const currentStatus = await getCurrentWorkflowStatus(workflowId, state)
    if (!canResumeWorkflow(currentStatus.status)) {
      return {
        status: 409,
        body: {
          error: `Cannot resume workflow in ${currentStatus.status} status`,
          currentStatus: currentStatus.status
        }
      }
    }

    const resumeStartTime = Date.now()
    let actualSnapshotId: string | undefined
    let configurationUpdated = false
    let estimatedCostIncrease = 0

    // Apply configuration updates if provided
    if (configurationUpdates) {
      const updateResult = await applyConfigurationUpdates(
        workflowId,
        workflow,
        configurationUpdates,
        state,
        logger
      )
      
      if (updateResult.success) {
        configurationUpdated = true
        estimatedCostIncrease = updateResult.costIncrease || 0
      }
    }

    // Restore from snapshot if requested
    if (resumeFromSnapshot) {
      const restoreResult = await restoreFromSnapshot(
        workflowId,
        snapshotId,
        state,
        logger
      )
      
      if (restoreResult.success) {
        actualSnapshotId = restoreResult.snapshotId
      }
    }

    // Resume workflow execution
    const resumeResult = await resumeWorkflowExecution(workflowId, reason, logger)
    if (!resumeResult.success) {
      return {
        status: 500,
        body: {
          error: 'Failed to resume workflow execution',
          details: resumeResult.error
        }
      }
    }

    // Update workflow status
    const resumedAt = new Date().toISOString()
    const newStatus = resumeResult.status || 'RUNNING'
    
    await state.set('workflow-status', workflowId, {
      workflowId,
      status: newStatus,
      previousStatus: currentStatus.status,
      resumedAt,
      resumeReason: reason,
      snapshotId: actualSnapshotId,
      configurationUpdated,
      lastUpdated: resumedAt
    })

    // Emit workflow resumed event
    await emit({
      topic: 'workflow-resumed',
      data: {
        workflowId,
        resumedAt,
        reason,
        resumeFromSnapshot: !!actualSnapshotId,
        snapshotId: actualSnapshotId,
        previousStatus: currentStatus.status,
        newStatus,
        configurationUpdated
      }
    })

    logger.info('Workflow resumed successfully', {
      workflowId,
      resumedAt,
      reason,
      snapshotId: actualSnapshotId,
      configurationUpdated,
      newStatus
    })

    return {
      status: 200,
      body: {
        workflowId,
        status: newStatus as any,
        resumedAt,
        reason,
        resumedFromSnapshot: !!actualSnapshotId,
        snapshotId: actualSnapshotId,
        previousStatus: currentStatus.status,
        configurationUpdated,
        estimatedCostIncrease: configurationUpdated ? estimatedCostIncrease : undefined
      }
    }

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    
    logger.error('Failed to resume workflow', {
      workflowId,
      error: errorMessage,
      stack: error instanceof Error ? error.stack : undefined
    })

    return {
      status: 500,
      body: {
        error: 'Failed to resume workflow',
        details: errorMessage
      }
    }
  }
}

async function getCurrentWorkflowStatus(workflowId: string, state: any): Promise<{ status: string; lastUpdated: string }> {
  try {
    const statusRecord = await state.get('workflow-status', workflowId)
    return statusRecord || { status: 'UNKNOWN', lastUpdated: new Date().toISOString() }
  } catch {
    return { status: 'UNKNOWN', lastUpdated: new Date().toISOString() }
  }
}

function canResumeWorkflow(status: string): boolean {
  const resumableStatuses = ['PAUSED', 'FAILED', 'STOPPED']
  return resumableStatuses.includes(status)
}

async function applyConfigurationUpdates(
  workflowId: string,
  workflow: any,
  updates: any,
  state: any,
  logger: any
): Promise<{ success: boolean; costIncrease?: number; error?: string }> {
  try {
    const updatedConfiguration = { ...workflow.configuration }
    let costIncrease = 0

    if (updates.modelType && updates.modelType !== workflow.configuration.modelType) {
      updatedConfiguration.modelType = updates.modelType
      costIncrease += 0.1 // Simplified cost calculation
    }

    if (updates.maxTokens) {
      updatedConfiguration.maxTokens = updates.maxTokens
    }
    if (updates.temperature !== undefined) {
      updatedConfiguration.temperature = updates.temperature
    }
    if (updates.timeout) {
      updatedConfiguration.timeout = updates.timeout
    }

    if (updates.budgetIncrease && updates.budgetIncrease > 0) {
      updatedConfiguration.budgetLimits.workflowBudget += updates.budgetIncrease
      
      const budget = await state.get('budgets', workflowId)
      if (budget) {
        budget.allocatedBudget += updates.budgetIncrease
        budget.lastUpdated = new Date().toISOString()
        await state.set('budgets', workflowId, budget)
      }
    }

    workflow.configuration = updatedConfiguration
    workflow.lastUpdated = new Date().toISOString()
    await state.set('workflows', workflowId, workflow)

    return { success: true, costIncrease }

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    return { success: false, error: errorMessage }
  }
}

async function restoreFromSnapshot(
  workflowId: string,
  snapshotId: string | undefined,
  state: any,
  logger: any
): Promise<{ success: boolean; snapshotId?: string; error?: string }> {
  try {
    let actualSnapshotId = snapshotId

    if (!actualSnapshotId) {
      const snapshots = await state.getGroup('workflow-snapshots') || {}
      const workflowSnapshots = Object.values(snapshots).filter((s: any) => s.workflowId === workflowId)
      
      if (workflowSnapshots.length === 0) {
        return { success: false, error: 'No snapshots found for workflow' }
      }

      workflowSnapshots.sort((a: any, b: any) => 
        new Date(b.capturedAt).getTime() - new Date(a.capturedAt).getTime()
      )
      actualSnapshotId = (workflowSnapshots[0] as any).snapshotId
    }

    const snapshot = await state.get('workflow-snapshots', actualSnapshotId)
    if (!snapshot) {
      return { success: false, error: `Snapshot not found: ${actualSnapshotId}` }
    }

    return { success: true, snapshotId: actualSnapshotId }

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    return { success: false, error: errorMessage }
  }
}

async function resumeWorkflowExecution(
  workflowId: string,
  reason: string,
  logger: any
): Promise<{ success: boolean; status?: string; error?: string }> {
  try {
    logger.info('Resuming workflow execution', { workflowId, reason })
    await new Promise(resolve => setTimeout(resolve, 100))
    return { success: true, status: 'RUNNING' }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    return { success: false, error: errorMessage }
  }
}