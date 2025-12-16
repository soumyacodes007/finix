import type { 
  BudgetValidationInput, 
  BudgetValidationResult, 
  BudgetTracker,
  BudgetType 
} from '../../types/budget.js'
import { estimateStepCost } from '../../utils/cost-estimation.js'
import { BudgetExceededError } from '../../errors/budget-exceeded.error.js'

/**
 * Validates budget constraints at multiple hierarchical levels
 * Implements Requirements 1.1, 1.2, 1.5
 */
export async function validateBudgetHierarchy(
  input: BudgetValidationInput,
  getBudgetTracker: (workflowId: string) => Promise<BudgetTracker | null>
): Promise<BudgetValidationResult> {
  
  // Estimate the cost of the step execution
  const estimatedCost = estimateStepCost(
    input.modelType,
    input.inputTokens,
    input.inputTokens * 0.5, // Estimate output tokens
    input.estimatedDuration
  )

  // Get current budget tracker
  const tracker = await getBudgetTracker(input.workflowId)
  if (!tracker) {
    throw new Error(`Budget tracker not found for workflow ${input.workflowId}`)
  }

  // Check hierarchical budget limits in order: workflow → workflow-type → tenant
  const budgetChecks: Array<{ type: BudgetType; allocated: number; spent: number }> = [
    { 
      type: 'workflow', 
      allocated: tracker.allocatedBudget, 
      spent: tracker.spentBudget 
    },
    // For demo purposes, using simple multipliers for workflow-type and tenant budgets
    { 
      type: 'workflow-type', 
      allocated: tracker.allocatedBudget * 10, // 10x workflow budget
      spent: tracker.spentBudget * 2 // Assume 2x current workflow spending
    },
    { 
      type: 'tenant', 
      allocated: tracker.allocatedBudget * 100, // 100x workflow budget
      spent: tracker.spentBudget * 20 // Assume 20x current workflow spending
    }
  ]

  // Check each budget level
  for (const check of budgetChecks) {
    const remainingBudget = check.allocated - check.spent
    
    if (estimatedCost > remainingBudget) {
      const preventedCost = estimatedCost - remainingBudget
      
      return {
        allowed: false,
        estimatedCost,
        preventedCost,
        budgetType: check.type,
        remainingBudget
      }
    }
  }

  // All budget checks passed
  return {
    allowed: true,
    estimatedCost,
    remainingBudget: tracker.allocatedBudget - tracker.spentBudget
  }
}

/**
 * Updates budget tracking after successful step execution
 */
export async function updateBudgetSpending(
  workflowId: string,
  actualCost: number,
  updateBudgetTracker: (workflowId: string, updates: Partial<BudgetTracker>) => Promise<void>
): Promise<void> {
  await updateBudgetTracker(workflowId, {
    spentBudget: actualCost,
    lastUpdated: new Date().toISOString()
  })
}

/**
 * Creates initial budget tracker for a new workflow
 */
export function createBudgetTracker(
  workflowId: string,
  workflowType: string,
  tenantId: string,
  allocatedBudget: number = 50.0 // Default $50 per workflow
): BudgetTracker {
  return {
    workflowId,
    workflowType,
    tenantId,
    allocatedBudget,
    spentBudget: 0,
    preventedCost: 0,
    lastUpdated: new Date().toISOString()
  }
}