import type { ApiRouteConfig, Handlers } from 'motia'
import { z } from 'zod'
import { BudgetValidationInputSchema, BudgetValidationResultSchema, ModelTypeSchema } from '../types/budget.js'
import { budgetService } from '../services/budget/index.js'
import { coreMiddleware } from '../middlewares/core.middleware.js'
import { BudgetExceededError } from '../errors/budget-exceeded.error.js'

export const config: ApiRouteConfig = {
  name: 'ValidateBudget',
  type: 'api',
  method: 'POST',
  path: '/workflows/:workflowId/validate-budget',
  description: 'Validates budget constraints before step execution',
  middleware: [coreMiddleware],
  emits: ['budget-exceeded'],
  flows: ['budget-management'],
  bodySchema: z.object({
    stepName: z.string().min(1, 'Step name is required'),
    modelType: ModelTypeSchema,
    inputTokens: z.number().min(1, 'Input tokens must be positive'),
    estimatedDuration: z.number().min(1, 'Duration must be positive')
  }),
  responseSchema: {
    200: z.object({ 
      allowed: z.boolean(), 
      estimatedCost: z.number(),
      remainingBudget: z.number()
    }),
    403: z.object({ 
      error: z.string(), 
      preventedCost: z.number(),
      budgetType: z.string(),
      remainingBudget: z.number()
    })
  }
}

export const handler: Handlers['ValidateBudget'] = async (req, { emit, logger, state }) => {
  const { workflowId } = req.pathParams
  const { stepName, modelType, inputTokens, estimatedDuration } = req.body

  logger.info('Budget validation requested', {
    workflowId,
    stepName,
    modelType,
    inputTokens,
    estimatedDuration
  })

  try {
    // Get budget tracker from state
    const getBudgetTracker = async (id: string) => {
      return await state.get('budget-trackers', id)
    }

    // Create validation input
    const validationInput = {
      workflowId,
      stepName,
      modelType,
      inputTokens,
      estimatedDuration
    }

    // Validate budget hierarchy
    const result = await budgetService.validateBudgetHierarchy(
      validationInput,
      getBudgetTracker
    )

    if (!result.allowed) {
      logger.warn('Budget limit exceeded', {
        workflowId,
        stepName,
        estimatedCost: result.estimatedCost,
        preventedCost: result.preventedCost,
        budgetType: result.budgetType,
        remainingBudget: result.remainingBudget
      })

      // Emit budget exceeded event for incident detection
      await emit({
        topic: 'budget-exceeded',
        data: {
          workflowId,
          preventedCost: result.preventedCost!,
          budgetType: result.budgetType!,
          estimatedCost: result.estimatedCost,
          remainingBudget: result.remainingBudget
        }
      })

      return {
        status: 403,
        body: {
          error: `Budget limit exceeded at ${result.budgetType} level`,
          preventedCost: result.preventedCost!,
          budgetType: result.budgetType!,
          remainingBudget: result.remainingBudget
        }
      }
    }

    logger.info('Budget validation passed', {
      workflowId,
      stepName,
      estimatedCost: result.estimatedCost,
      remainingBudget: result.remainingBudget
    })

    return {
      status: 200,
      body: {
        allowed: true,
        estimatedCost: result.estimatedCost,
        remainingBudget: result.remainingBudget
      }
    }

  } catch (error) {
    logger.error('Budget validation failed', {
      workflowId,
      stepName,
      error: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? error.stack : undefined
    })

    throw error
  }
}