import type { EventConfig, Handlers } from 'motia'
import { z } from 'zod'
import { WorkflowSnapshotSchema } from '../types/workflow.js'

export const config: EventConfig = {
  name: 'EnforceBudget',
  type: 'event',
  description: 'Handles budget exceeded events by pausing workflows and preserving state',
  subscribes: ['budget-exceeded'],
  emits: ['workflow-paused'],
  flows: ['budget-management', 'incident-management'],
  input: z.object({
    workflowId: z.string(),
    preventedCost: z.number(),
    budgetType: z.enum(['workflow', 'workflow-type', 'tenant']),
    estimatedCost: z.number(),
    remainingBudget: z.number()
  })
}

export const handler = async (input: any, { emit, logger, state }: any) => {
  const { workflowId, preventedCost, budgetType, estimatedCost, remainingBudget } = input

  logger.info('Budget enforcement triggered', {
    workflowId,
    preventedCost,
    budgetType,
    estimatedCost,
    remainingBudget
  })

  try {
    // Take workflow state snapshot before pausing (Requirement 1.3)
    const workflowSnapshot = {
      workflowId,
      snapshotId: `budget-${Date.now()}`,
      state: {
        // In a real implementation, this would capture actual workflow state
        pauseReason: 'BUDGET_EXCEEDED',
        budgetType,
        preventedCost,
        estimatedCost,
        remainingBudget
      },
      currentStep: 'budget-validation',
      stepHistory: ['initialize', 'budget-validation'],
      createdAt: new Date().toISOString()
    }

    // Store snapshot in state management
    await state.set('workflow-snapshots', workflowId, workflowSnapshot)

    logger.info('Workflow snapshot created', {
      workflowId,
      snapshotId: workflowSnapshot.snapshotId
    })

    // Update budget tracker with prevented cost (Requirement 1.4)
    const budgetTracker = await state.get('budget-trackers', workflowId)
    if (budgetTracker) {
      const updatedTracker = {
        ...budgetTracker,
        preventedCost: (budgetTracker.preventedCost || 0) + preventedCost,
        lastUpdated: new Date().toISOString()
      }

      await state.set('budget-trackers', workflowId, updatedTracker)

      logger.info('Budget tracker updated with prevented cost', {
        workflowId,
        totalPreventedCost: updatedTracker.preventedCost
      })
    }

    // Emit workflow paused event for orchestration
    await emit({
      topic: 'workflow-paused',
      data: {
        workflowId,
        reason: 'BUDGET_EXCEEDED',
        snapshotId: workflowSnapshot.snapshotId,
        preventedCost,
        budgetType
      }
    })

    logger.info('Budget enforcement completed successfully', {
      workflowId,
      preventedCost,
      budgetType
    })

  } catch (error) {
    logger.error('Budget enforcement failed', {
      workflowId,
      error: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? error.stack : undefined
    })

    throw error
  }
}