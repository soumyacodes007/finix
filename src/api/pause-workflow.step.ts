import type { ApiRouteConfig } from 'motia'
import { z } from 'zod'

/**
 * API endpoint for manually pausing workflows
 * Provides manual workflow control capabilities
 * Requirements: 3.1, 3.4
 */
export const config: ApiRouteConfig = {
  name: 'PauseWorkflow',
  type: 'api',
  method: 'POST',
  path: '/workflows/:workflowId/pause',
  description: 'Manually pause a running workflow with state preservation',
  emits: ['workflow-paused'],

  bodySchema: z.object({
    reason: z.string().min(1).max(500),
    preserveState: z.boolean().default(true),
    pauseType: z.enum(['manual', 'maintenance', 'budget', 'emergency']).default('manual'),
    metadata: z.record(z.string(), z.string()).optional()
  }),
  responseSchema: {
    200: z.object({
      workflowId: z.string(),
      status: z.enum(['PAUSED']),
      pausedAt: z.string(),
      reason: z.string(),
      snapshotId: z.string().optional(),
      previousStatus: z.string(),
      pauseDurationEstimate: z.string().optional()
    }),
    404: z.object({ error: z.string() }),
    409: z.object({ error: z.string(), currentStatus: z.string() }),
    500: z.object({ error: z.string() })
  }
}

export const handler = async (req: any, { logger, state, emit }: any) => {
  const { workflowId } = req.pathParams || req.params || {}
  const { reason, preserveState, pauseType, metadata } = req.body

  logger.info('Workflow pause requested', {
    workflowId,
    reason,
    pauseType,
    preserveState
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

    // Check if workflow can be paused
    const currentStatus = await getCurrentWorkflowStatus(workflowId, state)
    if (!canPauseWorkflow(currentStatus.status)) {
      return {
        status: 409,
        body: {
          error: `Cannot pause workflow in ${currentStatus.status} status`,
          currentStatus: currentStatus.status
        }
      }
    }

    const pauseStartTime = Date.now()
    let snapshotId: string | undefined

    // Take state snapshot if requested
    if (preserveState) {
      const snapshotResult = await captureWorkflowSnapshot(workflowId, state, logger)
      if (snapshotResult.success) {
        snapshotId = snapshotResult.snapshotId
      } else {
        logger.warn('Failed to capture workflow snapshot', {
          workflowId,
          error: snapshotResult.error
        })
      }
    }

    // Pause the workflow
    const pauseResult = await pauseWorkflowExecution(workflowId, reason, logger)
    if (!pauseResult.success) {
      return {
        status: 500,
        body: {
          error: 'Failed to pause workflow execution',
          details: pauseResult.error
        }
      }
    }

    // Update workflow status
    const pausedAt = new Date().toISOString()
    await state.set('workflow-status', workflowId, {
      workflowId,
      status: 'PAUSED',
      previousStatus: currentStatus.status,
      pausedAt,
      pauseReason: reason,
      pauseType,
      snapshotId,
      lastUpdated: pausedAt
    })

    // Store pause metadata
    const pauseMetadata = {
      workflowId,
      pausedAt,
      pausedBy: 'manual-api',
      reason,
      pauseType,
      preserveState,
      snapshotId,
      previousStatus: currentStatus.status,
      metadata: metadata || {},
      pauseDurationMs: Date.now() - pauseStartTime
    }

    await state.set('workflow-pauses', `${workflowId}-${pauseStartTime}`, pauseMetadata)

    // Emit workflow paused event
    await emit({
      topic: 'workflow-paused',
      data: {
        workflowId,
        pausedAt,
        reason,
        pauseType,
        snapshotId,
        previousStatus: currentStatus.status
      }
    })

    logger.info('Workflow paused successfully', {
      workflowId,
      pausedAt,
      reason,
      snapshotId,
      previousStatus: currentStatus.status
    })

    return {
      status: 200,
      body: {
        workflowId,
        status: 'PAUSED' as const,
        pausedAt,
        reason,
        snapshotId,
        previousStatus: currentStatus.status,
        pauseDurationEstimate: estimatePauseDuration(pauseType)
      }
    }

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    
    logger.error('Failed to pause workflow', {
      workflowId,
      error: errorMessage,
      stack: error instanceof Error ? error.stack : undefined
    })

    return {
      status: 500,
      body: {
        error: 'Failed to pause workflow',
        details: errorMessage
      }
    }
  }
}

/**
 * Get current workflow status
 */
async function getCurrentWorkflowStatus(workflowId: string, state: any): Promise<{ status: string; lastUpdated: string }> {
  try {
    const statusRecord = await state.get('workflow-status', workflowId)
    return statusRecord || { status: 'UNKNOWN', lastUpdated: new Date().toISOString() }
  } catch {
    return { status: 'UNKNOWN', lastUpdated: new Date().toISOString() }
  }
}

/**
 * Check if workflow can be paused
 */
function canPauseWorkflow(status: string): boolean {
  const pausableStatuses = ['RUNNING', 'STARTING', 'WAITING', 'RETRYING']
  return pausableStatuses.includes(status)
}

/**
 * Capture workflow state snapshot
 */
async function captureWorkflowSnapshot(
  workflowId: string,
  state: any,
  logger: any
): Promise<{ success: boolean; snapshotId?: string; error?: string }> {
  try {
    const snapshotId = `snapshot-${workflowId}-${Date.now()}`
    
    // In a real implementation, this would capture complete workflow state
    const workflowSnapshot = {
      workflowId,
      snapshotId,
      capturedAt: new Date().toISOString(),
      captureMethod: 'manual-pause',
      // Placeholder for actual workflow state
      currentStep: 'unknown',
      variables: {},
      executionContext: {},
      stepHistory: []
    }
    
    await state.set('workflow-snapshots', snapshotId, workflowSnapshot)
    
    logger.info('Workflow snapshot captured for manual pause', {
      workflowId,
      snapshotId
    })
    
    return { success: true, snapshotId }
    
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    logger.error('Failed to capture workflow snapshot', {
      workflowId,
      error: errorMessage
    })
    return { success: false, error: errorMessage }
  }
}

/**
 * Pause workflow execution
 */
async function pauseWorkflowExecution(
  workflowId: string,
  reason: string,
  logger: any
): Promise<{ success: boolean; error?: string }> {
  try {
    // In a real implementation, this would:
    // 1. Send pause signal to workflow engine
    // 2. Stop current step execution
    // 3. Cancel queued steps
    // 4. Preserve execution state
    
    logger.info('Pausing workflow execution', {
      workflowId,
      reason
    })

    // Simulate pause operation
    await new Promise(resolve => setTimeout(resolve, 100))

    return { success: true }

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    logger.error('Failed to pause workflow execution', {
      workflowId,
      error: errorMessage
    })
    return { success: false, error: errorMessage }
  }
}

/**
 * Estimate pause duration based on pause type
 */
function estimatePauseDuration(pauseType: string): string {
  const estimates = {
    'manual': 'Indefinite (until manually resumed)',
    'maintenance': '1-4 hours',
    'budget': 'Until budget is increased',
    'emergency': '15-60 minutes'
  }
  
  return estimates[pauseType as keyof typeof estimates] || 'Unknown'
}