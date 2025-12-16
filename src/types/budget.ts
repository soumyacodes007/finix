import { z } from 'zod'

// Budget types
export const BudgetTypeSchema = z.enum(['workflow', 'workflow-type', 'tenant'])
export type BudgetType = z.infer<typeof BudgetTypeSchema>

export const ModelTypeSchema = z.enum(['gpt-4', 'gpt-3.5-turbo', 'claude-sonnet', 'claude-haiku'])
export type ModelType = z.infer<typeof ModelTypeSchema>

// Budget Tracker model
export const BudgetTrackerSchema = z.object({
  workflowId: z.string(),
  workflowType: z.string(),
  tenantId: z.string(),
  allocatedBudget: z.number(),
  spentBudget: z.number(),
  preventedCost: z.number(),
  lastUpdated: z.string()
})

export type BudgetTracker = z.infer<typeof BudgetTrackerSchema>

// Budget validation input
export const BudgetValidationInputSchema = z.object({
  workflowId: z.string(),
  stepName: z.string(),
  modelType: ModelTypeSchema,
  inputTokens: z.number(),
  estimatedDuration: z.number()
})

export type BudgetValidationInput = z.infer<typeof BudgetValidationInputSchema>

// Budget validation result
export const BudgetValidationResultSchema = z.object({
  allowed: z.boolean(),
  estimatedCost: z.number(),
  preventedCost: z.number().optional(),
  budgetType: BudgetTypeSchema.optional(),
  remainingBudget: z.number()
})

export type BudgetValidationResult = z.infer<typeof BudgetValidationResultSchema>

// Budget exceeded event
export const BudgetExceededEventSchema = z.object({
  workflowId: z.string(),
  preventedCost: z.number(),
  budgetType: BudgetTypeSchema,
  estimatedCost: z.number(),
  remainingBudget: z.number()
})

export type BudgetExceededEvent = z.infer<typeof BudgetExceededEventSchema>