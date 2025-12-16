import type { ApiRouteConfig, Handlers } from 'motia'
import { z } from 'zod'
import { BudgetTrackerSchema } from '../types/budget.js'
import { budgetService } from '../services/budget/index.js'
import { coreMiddleware } from '../middlewares/core.middleware.js'

export const config: ApiRouteConfig = {
  name: 'InitializeBudget',
  type: 'api',
  method: 'POST',
  path: '/workflows/:workflowId/budget',
  description: 'Initializes budget tracking for a workflow',
  middleware: [coreMiddleware],
  emits: [],
  flows: ['budget-management'],
  bodySchema: z.object({
    workflowType: z.string().min(1, 'Workflow type is required'),
    tenantId: z.string().min(1, 'Tenant ID is required'),
    allocatedBudget: z.number().min(0.01, 'Budget must be at least $0.01').optional()
  }),
  responseSchema: {
    201: BudgetTrackerSchema,
    409: z.object({ error: z.string() })
  }
}

export const handler: Handlers['InitializeBudget'] = async (req, { logger, state }) => {
  const { workflowId } = req.pathParams
  const { workflowType, tenantId, allocatedBudget } = req.body

  logger.info('Initializing budget tracker', {
    workflowId,
    workflowType,
    tenantId,
    allocatedBudget
  })

  try {
    // Check if budget tracker already exists
    const existingTracker = await state.get('budget-trackers', workflowId)
    if (existingTracker) {
      logger.warn('Budget tracker already exists', { workflowId })
      return {
        status: 409,
        body: { error: 'Budget tracker already exists for this workflow' }
      }
    }

    // Create new budget tracker
    const tracker = budgetService.createBudgetTracker(
      workflowId,
      workflowType,
      tenantId,
      allocatedBudget
    )

    // Store in state management
    await state.set('budget-trackers', workflowId, tracker)

    logger.info('Budget tracker created successfully', {
      workflowId,
      allocatedBudget: tracker.allocatedBudget
    })

    return {
      status: 201,
      body: tracker
    }

  } catch (error) {
    logger.error('Failed to initialize budget tracker', {
      workflowId,
      error: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? error.stack : undefined
    })

    throw error
  }
}