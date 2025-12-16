import type { SandboxResult, SandboxStatus } from '../types/strategy.js'

/**
 * Calculates fitness score for a repair strategy based on sandbox results
 * Formula: (success ? 1000 : 0) - cost - (duration/10)
 * 
 * Higher scores are better:
 * - Success gives 1000 points base
 * - Lower cost is better (subtracted from score)
 * - Faster execution is better (duration penalty reduced)
 */
export function calculateFitnessScore(
  status: SandboxStatus,
  costIncurred: number,
  durationMs: number
): number {
  const successBonus = status === 'SUCCESS' ? 1000 : 0
  const costPenalty = costIncurred
  const durationPenalty = durationMs / 10
  
  return successBonus - costPenalty - durationPenalty
}

/**
 * Selects the winning strategy from a list of sandbox results
 * Returns the strategy with the highest fitness score
 */
export function selectWinningStrategy(results: SandboxResult[]): SandboxResult | null {
  if (results.length === 0) {
    return null
  }
  
  // Calculate fitness scores for all results
  const resultsWithScores = results.map(result => ({
    ...result,
    fitnessScore: calculateFitnessScore(result.status, result.costIncurred, result.durationMs)
  }))
  
  // Find the result with the highest fitness score
  return resultsWithScores.reduce((winner, current) => 
    current.fitnessScore > winner.fitnessScore ? current : winner
  )
}

/**
 * Validates that fitness score calculation is consistent
 * Used for testing and verification
 */
export function validateFitnessScore(result: SandboxResult): boolean {
  const expectedScore = calculateFitnessScore(
    result.status,
    result.costIncurred,
    result.durationMs
  )
  
  // Allow for small floating point differences
  return Math.abs(result.fitnessScore - expectedScore) < 0.001
}

/**
 * Determines if any strategies in the results were successful
 */
export function hasSuccessfulStrategy(results: SandboxResult[]): boolean {
  return results.some(result => result.status === 'SUCCESS')
}

/**
 * Gets summary statistics for a set of sandbox results
 */
export function getSandboxSummary(results: SandboxResult[]) {
  const successful = results.filter(r => r.status === 'SUCCESS').length
  const failed = results.filter(r => r.status === 'FAILED').length
  const timedOut = results.filter(r => r.status === 'TIMEOUT').length
  
  const avgDuration = results.length > 0 
    ? results.reduce((sum, r) => sum + r.durationMs, 0) / results.length 
    : 0
    
  const totalCost = results.reduce((sum, r) => sum + r.costIncurred, 0)
  
  return {
    total: results.length,
    successful,
    failed,
    timedOut,
    avgDuration,
    totalCost,
    hasWinner: successful > 0
  }
}