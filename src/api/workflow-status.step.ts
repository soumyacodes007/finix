import type { ApiRouteConfig } from 'motia'
import { z } from 'zod'

/**
 * API endpoint for workflow status and progress tracking
 * Provides comprehensive workflow monitoring capabilities
 * Requirements: 3.1, 3.4
 */
export const config: ApiRouteConfig = {
  name: 'WorkflowStatus',
  type: 'api',
  method: 'GET',
  path: '/workflows/:workflowId/status',
  description: 'Get detailed workflow status, progress, and execution metrics',
  emits: [],
  queryParams: [
    { name: 'includeHistory', description: 'Include workflow execution history' },
    { name: 'includeSnapshots', description: 'Include available snapshots' },
    { name: 'includeMetrics', description: 'Include performance metrics' }
  ],
  responseSchema: {
    200: z.object({
      workflowId: z.string(),
      status: z.enum(['CREATED', 'STARTING', 'RUNNING', 'PAUSED', 'COMPLETED', 'FAILED', 'STOPPED', 'ESCALATED']),
      currentStep: z.string().optional(),
      progress: z.object({
        completedSteps: z.number(),
        totalSteps: z.number(),
        percentComplete: z.number(),
        estimatedTimeRemaining: z.number().optional()
      }),
      execution: z.object({
        startedAt: z.string().optional(),
        lastUpdated: z.string(),
        duration: z.number().optional(),
        pausedDuration: z.number().optional()
      }),
      budget: z.object({
        allocated: z.number(),
        spent: z.number(),
        remaining: z.number(),
        utilizationPercent: z.number()
      }),
      configuration: z.any(),
      statusHistory: z.array(z.object({
        status: z.string(),
        timestamp: z.string(),
        reason: z.string().optional(),
        triggeredBy: z.string().optional()
      })).optional(),
      snapshots: z.array(z.object({
        snapshotId: z.string(),
        capturedAt: z.string(),
        captureReason: z.string(),
        size: z.number().optional()
      })).optional(),
      metrics: z.object({
        totalCost: z.number(),
        avgStepDuration: z.number(),
        errorCount: z.number(),
        retryCount: z.number(),
        lastError: z.string().optional()
      }).optional()
    }),
    404: z.object({ error: z.string() }),
    500: z.object({ error: z.string() })
  }
}

export const handler = async (req: any, { logger, state }: any) => {
  const { workflowId } = req.pathParams || req.params || {}
  const { includeHistory, includeSnapshots, includeMetrics } = req.query || {}

  logger.info('Workflow status requested', {
    workflowId,
    includeHistory,
    includeSnapshots,
    includeMetrics
  })

  try {
    // Get workflow
    const workflow = await state.get('workflows', workflowId)
    if (!workflow) {
      return {
        status: 404,
        body: {
          error: `Workflow not found: ${workflowId}`
        }
      }
    }

    // Get current status
    const currentStatus = await state.get('workflow-status', workflowId)
    if (!currentStatus) {
      return {
        status: 404,
        body: {
          error: `Workflow status not found: ${workflowId}`
        }
      }
    }

    // Get budget information
    const budget = await state.get('budgets', workflowId) || {
      allocatedBudget: 0,
      spentBudget: 0,
      preventedCost: 0
    }

    // Calculate progress
    const progress = await calculateWorkflowProgress(workflowId, state, logger)

    // Calculate execution metrics
    const execution = calculateExecutionMetrics(workflow, currentStatus)

    // Build response
    const response: any = {
      workflowId,
      status: currentStatus.status,
      currentStep: currentStatus.currentStep || 'unknown',
      progress: {
        completedSteps: progress.completedSteps,
        totalSteps: progress.totalSteps,
        percentComplete: progress.percentComplete,
        estimatedTimeRemaining: progress.estimatedTimeRemaining
      },
      execution,
      budget: {
        allocated: budget.allocatedBudget,
        spent: budget.spentBudget,
        remaining: Math.max(0, budget.allocatedBudget - budget.spentBudget),
        utilizationPercent: budget.allocatedBudget > 0 
          ? Math.round((budget.spentBudget / budget.allocatedBudget) * 100)
          : 0
      },
      configuration: workflow.configuration
    }

    // Include status history if requested
    if (includeHistory) {
      response.statusHistory = await getStatusHistory(workflowId, state, logger)
    }

    // Include snapshots if requested
    if (includeSnapshots) {
      response.snapshots = await getWorkflowSnapshots(workflowId, state, logger)
    }

    // Include metrics if requested
    if (includeMetrics) {
      response.metrics = await calculateWorkflowMetrics(workflowId, state, logger)
    }

    logger.info('Workflow status retrieved successfully', {
      workflowId,
      status: currentStatus.status,
      progress: response.progress.percentComplete,
      budgetUtilization: response.budget.utilizationPercent
    })

    return {
      status: 200,
      body: response
    }

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    
    logger.error('Failed to get workflow status', {
      workflowId,
      error: errorMessage,
      stack: error instanceof Error ? error.stack : undefined
    })

    return {
      status: 500,
      body: {
        error: 'Failed to get workflow status',
        details: errorMessage
      }
    }
  }
}

/**
 * Calculate workflow progress
 */
async function calculateWorkflowProgress(
  workflowId: string,
  state: any,
  logger: any
): Promise<{
  completedSteps: number
  totalSteps: number
  percentComplete: number
  estimatedTimeRemaining?: number
}> {
  try {
    // In a real implementation, this would query the workflow engine
    // For now, we'll simulate progress calculation
    
    const completedSteps = Math.floor(Math.random() * 10) + 1
    const totalSteps = Math.floor(Math.random() * 5) + completedSteps + 1
    const percentComplete = Math.round((completedSteps / totalSteps) * 100)
    
    // Estimate time remaining based on average step duration
    const avgStepDuration = 30000 // 30 seconds per step (example)
    const remainingSteps = totalSteps - completedSteps
    const estimatedTimeRemaining = remainingSteps * avgStepDuration

    return {
      completedSteps,
      totalSteps,
      percentComplete,
      estimatedTimeRemaining: estimatedTimeRemaining > 0 ? estimatedTimeRemaining : undefined
    }

  } catch (error) {
    logger.error('Failed to calculate workflow progress', {
      workflowId,
      error: error instanceof Error ? error.message : 'Unknown error'
    })
    
    return {
      completedSteps: 0,
      totalSteps: 1,
      percentComplete: 0
    }
  }
}

/**
 * Calculate execution metrics
 */
function calculateExecutionMetrics(workflow: any, currentStatus: any): any {
  const now = Date.now()
  const createdAt = new Date(workflow.createdAt).getTime()
  const startedAt = workflow.startedAt ? new Date(workflow.startedAt).getTime() : null
  
  let duration: number | undefined
  let pausedDuration = 0

  if (startedAt) {
    duration = now - startedAt
    
    // Calculate paused duration if workflow has been paused
    if (currentStatus.pausedAt) {
      const pausedAt = new Date(currentStatus.pausedAt).getTime()
      if (currentStatus.status === 'PAUSED') {
        pausedDuration = now - pausedAt
      } else if (currentStatus.resumedAt) {
        const resumedAt = new Date(currentStatus.resumedAt).getTime()
        pausedDuration = resumedAt - pausedAt
      }
    }
  }

  return {
    startedAt: workflow.startedAt,
    lastUpdated: currentStatus.lastUpdated,
    duration,
    pausedDuration: pausedDuration > 0 ? pausedDuration : undefined
  }
}

/**
 * Get workflow status history
 */
async function getStatusHistory(
  workflowId: string,
  state: any,
  logger: any
): Promise<any[]> {
  try {
    // In a real implementation, this would query status change history
    // For now, we'll return a simulated history
    
    const history = [
      {
        status: 'CREATED',
        timestamp: new Date(Date.now() - 300000).toISOString(),
        reason: 'Workflow created via API',
        triggeredBy: 'api'
      },
      {
        status: 'STARTING',
        timestamp: new Date(Date.now() - 290000).toISOString(),
        reason: 'Workflow initialization completed',
        triggeredBy: 'system'
      },
      {
        status: 'RUNNING',
        timestamp: new Date(Date.now() - 280000).toISOString(),
        reason: 'Workflow execution started',
        triggeredBy: 'system'
      }
    ]

    return history

  } catch (error) {
    logger.error('Failed to get status history', {
      workflowId,
      error: error instanceof Error ? error.message : 'Unknown error'
    })
    return []
  }
}

/**
 * Get workflow snapshots
 */
async function getWorkflowSnapshots(
  workflowId: string,
  state: any,
  logger: any
): Promise<any[]> {
  try {
    const snapshots = await state.getGroup('workflow-snapshots') || {}
    const workflowSnapshots = Object.values(snapshots)
      .filter((s: any) => s.workflowId === workflowId)
      .map((s: any) => ({
        snapshotId: s.snapshotId,
        capturedAt: s.capturedAt,
        captureReason: s.captureMethod || 'unknown',
        size: JSON.stringify(s).length // Approximate size
      }))
      .sort((a: any, b: any) => 
        new Date(b.capturedAt).getTime() - new Date(a.capturedAt).getTime()
      )

    return workflowSnapshots

  } catch (error) {
    logger.error('Failed to get workflow snapshots', {
      workflowId,
      error: error instanceof Error ? error.message : 'Unknown error'
    })
    return []
  }
}

/**
 * Calculate workflow metrics
 */
async function calculateWorkflowMetrics(
  workflowId: string,
  state: any,
  logger: any
): Promise<any> {
  try {
    // In a real implementation, this would aggregate execution metrics
    // For now, we'll return simulated metrics
    
    const budget = await state.get('budgets', workflowId) || { spentBudget: 0 }
    
    return {
      totalCost: budget.spentBudget,
      avgStepDuration: 25000, // 25 seconds average
      errorCount: Math.floor(Math.random() * 3),
      retryCount: Math.floor(Math.random() * 2),
      lastError: Math.random() > 0.7 ? 'Rate limit exceeded' : undefined
    }

  } catch (error) {
    logger.error('Failed to calculate workflow metrics', {
      workflowId,
      error: error instanceof Error ? error.message : 'Unknown error'
    })
    
    return {
      totalCost: 0,
      avgStepDuration: 0,
      errorCount: 0,
      retryCount: 0
    }
  }
}