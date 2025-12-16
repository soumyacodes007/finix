import type { ModelType } from '../types/budget.js'

// Model pricing per 1K tokens (approximate rates)
const MODEL_PRICING: Record<ModelType, { input: number; output: number }> = {
  'gpt-4': { input: 0.03, output: 0.06 },
  'gpt-3.5-turbo': { input: 0.0015, output: 0.002 },
  'claude-sonnet': { input: 0.003, output: 0.015 },
  'claude-haiku': { input: 0.00025, output: 0.00125 }
}

/**
 * Estimates the cost of a step execution based on model type and token usage
 */
export function estimateStepCost(
  modelType: ModelType,
  inputTokens: number,
  estimatedOutputTokens: number = inputTokens * 0.5, // Default assumption
  estimatedDuration: number = 30000 // Default 30 seconds
): number {
  const pricing = MODEL_PRICING[modelType]
  
  const inputCost = (inputTokens / 1000) * pricing.input
  const outputCost = (estimatedOutputTokens / 1000) * pricing.output
  
  // Add a small duration-based cost factor (compute time)
  const durationCost = (estimatedDuration / 1000) * 0.001 // $0.001 per second
  
  return inputCost + outputCost + durationCost
}

/**
 * Estimates output tokens based on input tokens and model type
 */
export function estimateOutputTokens(inputTokens: number, modelType: ModelType): number {
  // Different models have different typical output ratios
  const outputRatios: Record<ModelType, number> = {
    'gpt-4': 0.6, // Tends to be more verbose
    'gpt-3.5-turbo': 0.4,
    'claude-sonnet': 0.5,
    'claude-haiku': 0.3 // More concise
  }
  
  return Math.round(inputTokens * outputRatios[modelType])
}

/**
 * Calculates cost saved by pausing workflows before they complete
 */
export function calculateCostSaved(
  workflowIds: string[],
  averageWorkflowCost: number = 5.0 // Default $5 per workflow
): number {
  return workflowIds.length * averageWorkflowCost
}

/**
 * Calculates cost prevented by budget enforcement
 */
export function calculateCostPrevented(
  estimatedCost: number,
  remainingBudget: number
): number {
  return Math.max(0, estimatedCost - remainingBudget)
}

/**
 * Gets the cost multiplier for different strategy types
 * Some strategies may be more or less expensive than the original
 */
export function getStrategyCostMultiplier(strategyType: string): number {
  const multipliers: Record<string, number> = {
    'MODEL_SWAP': 0.8, // Usually cheaper model
    'TIMEOUT': 1.0, // Same cost
    'RETRY': 1.2, // May cost more due to retries
    'FALLBACK': 0.6, // Usually simpler/cheaper approach
    'PARAMETER': 0.9 // Usually slight optimization
  }
  
  return multipliers[strategyType] || 1.0
}

/**
 * Estimates the total cost impact of an incident resolution
 */
export function estimateIncidentCostImpact(
  affectedWorkflowCount: number,
  averageWorkflowCost: number,
  strategyCostMultiplier: number = 0.8
): {
  costSaved: number
  estimatedNewCost: number
  totalSavings: number
} {
  const costSaved = affectedWorkflowCount * averageWorkflowCost
  const estimatedNewCost = affectedWorkflowCount * averageWorkflowCost * strategyCostMultiplier
  const totalSavings = costSaved - estimatedNewCost
  
  return {
    costSaved,
    estimatedNewCost,
    totalSavings
  }
}