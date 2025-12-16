import type { Antibody, AntibodyMatch } from '../../types/antibody.js'
import { AntibodyManager } from './antibody-manager.js'

/**
 * Antibody Matcher Service
 * Provides high-level antibody matching and application logic
 * Implements Requirements 7.2, 7.3, 7.5
 */
export class AntibodyMatcher {
  private antibodyManager: AntibodyManager
  private logger: any

  constructor(state: any, logger: any) {
    this.antibodyManager = new AntibodyManager(state, logger)
    this.logger = logger
  }

  /**
   * Checks if an incident can be resolved using existing antibodies
   * Implements Requirement 7.2: Check antibody store for matching incident signatures
   */
  async checkForAntibodyMatch(
    incidentSignature: string,
    confidenceThreshold: number = 0.80
  ): Promise<{
    canApplyAntibody: boolean
    antibody?: Antibody
    reason: string
  }> {
    try {
      this.logger.info('Checking for antibody match', {
        incidentSignature,
        confidenceThreshold
      })

      // Find matching antibody
      const match = await this.antibodyManager.findMatchingAntibody(incidentSignature)

      if (!match.found || !match.antibody) {
        return {
          canApplyAntibody: false,
          reason: 'No matching antibody found'
        }
      }

      const antibody = match.antibody

      // Check confidence threshold (Requirement 7.3)
      if (!this.antibodyManager.isAntibodyApplicable(antibody, confidenceThreshold)) {
        return {
          canApplyAntibody: false,
          antibody,
          reason: `Antibody confidence ${antibody.confidenceScore} below threshold ${confidenceThreshold}`
        }
      }

      // Additional checks for antibody health
      const healthCheck = this.performAntibodyHealthCheck(antibody)
      if (!healthCheck.healthy) {
        return {
          canApplyAntibody: false,
          antibody,
          reason: healthCheck.reason
        }
      }

      this.logger.info('High-confidence antibody found for direct application', {
        incidentSignature,
        antibodyId: antibody.antibodyId,
        confidenceScore: antibody.confidenceScore,
        timesApplied: antibody.timesApplied,
        successRate: antibody.successRate
      })

      return {
        canApplyAntibody: true,
        antibody,
        reason: 'High-confidence antibody available for direct application'
      }

    } catch (error) {
      this.logger.error('Error checking for antibody match', {
        incidentSignature,
        error: error instanceof Error ? error.message : 'Unknown error'
      })

      return {
        canApplyAntibody: false,
        reason: `Antibody matching failed: ${error instanceof Error ? error.message : 'Unknown error'}`
      }
    }
  }

  /**
   * Gets antibody application recommendations based on incident history
   */
  async getAntibodyRecommendations(
    incidentSignature: string
  ): Promise<{
    recommendations: Array<{
      antibody: Antibody
      score: number
      reason: string
    }>
    totalAntibodies: number
  }> {
    try {
      const allAntibodies = await this.antibodyManager.getAllAntibodies()
      const recommendations: Array<{
        antibody: Antibody
        score: number
        reason: string
      }> = []

      // Find exact matches
      const exactMatches = allAntibodies.filter(
        a => a.incidentSignature === incidentSignature
      )

      for (const antibody of exactMatches) {
        const score = this.calculateAntibodyScore(antibody)
        const reason = this.getScoreReason(antibody, score)
        
        recommendations.push({
          antibody,
          score,
          reason
        })
      }

      // Sort by score (highest first)
      recommendations.sort((a, b) => b.score - a.score)

      this.logger.info('Antibody recommendations generated', {
        incidentSignature,
        totalRecommendations: recommendations.length,
        totalAntibodies: allAntibodies.length,
        topScore: recommendations[0]?.score || 0
      })

      return {
        recommendations,
        totalAntibodies: allAntibodies.length
      }

    } catch (error) {
      this.logger.error('Failed to get antibody recommendations', {
        incidentSignature,
        error: error instanceof Error ? error.message : 'Unknown error'
      })

      return {
        recommendations: [],
        totalAntibodies: 0
      }
    }
  }

  /**
   * Records the result of an antibody application for learning
   */
  async recordAntibodyApplication(
    antibodyId: string,
    wasSuccessful: boolean,
    recoveryTimeMs: number,
    additionalMetrics?: {
      workflowsAffected: number
      workflowsSuccessful: number
      errorDetails?: string
    }
  ): Promise<void> {
    try {
      // Update antibody usage statistics
      await this.antibodyManager.updateAntibodyUsage(
        antibodyId,
        wasSuccessful,
        recoveryTimeMs
      )

      this.logger.info('Antibody application recorded', {
        antibodyId,
        wasSuccessful,
        recoveryTimeMs,
        additionalMetrics
      })

      // If application failed, consider reducing confidence more aggressively
      if (!wasSuccessful && additionalMetrics?.errorDetails) {
        this.logger.warn('Antibody application failed - may need review', {
          antibodyId,
          errorDetails: additionalMetrics.errorDetails,
          workflowsAffected: additionalMetrics.workflowsAffected,
          workflowsSuccessful: additionalMetrics.workflowsSuccessful
        })
      }

    } catch (error) {
      this.logger.error('Failed to record antibody application', {
        antibodyId,
        wasSuccessful,
        error: error instanceof Error ? error.message : 'Unknown error'
      })
    }
  }

  /**
   * Performs health checks on an antibody before application
   */
  private performAntibodyHealthCheck(antibody: Antibody): {
    healthy: boolean
    reason: string
  } {
    // Check if antibody is too old (older than 30 days)
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
    const createdAt = new Date(antibody.createdAt)
    
    if (createdAt < thirtyDaysAgo && antibody.timesApplied === 0) {
      return {
        healthy: false,
        reason: 'Antibody is too old and has never been applied'
      }
    }

    // Check if antibody has been failing recently
    if (antibody.timesApplied >= 5 && antibody.successRate < 0.5) {
      return {
        healthy: false,
        reason: 'Antibody has low success rate with sufficient usage'
      }
    }

    // Check if antibody strategy code is valid
    try {
      JSON.parse(antibody.strategyCode)
    } catch (error) {
      return {
        healthy: false,
        reason: 'Antibody strategy code is not valid JSON'
      }
    }

    return {
      healthy: true,
      reason: 'Antibody passed all health checks'
    }
  }

  /**
   * Calculates a composite score for antibody ranking
   */
  private calculateAntibodyScore(antibody: Antibody): number {
    let score = 0

    // Base score from confidence (0-95 points)
    score += antibody.confidenceScore * 100

    // Bonus for high success rate (0-10 points)
    score += antibody.successRate * 10

    // Bonus for recent usage (0-5 points)
    const daysSinceLastUsed = (Date.now() - new Date(antibody.lastUsedAt).getTime()) / (1000 * 60 * 60 * 24)
    if (daysSinceLastUsed < 7) {
      score += 5 - (daysSinceLastUsed / 7) * 5
    }

    // Bonus for sufficient usage history (0-5 points)
    if (antibody.timesApplied >= 3) {
      score += Math.min(5, antibody.timesApplied)
    }

    // Penalty for very slow recovery time (0 to -10 points)
    const avgRecoveryMinutes = antibody.avgRecoveryTimeMs / (1000 * 60)
    if (avgRecoveryMinutes > 30) {
      score -= Math.min(10, (avgRecoveryMinutes - 30) / 6)
    }

    return Math.max(0, score)
  }

  /**
   * Provides human-readable reason for antibody score
   */
  private getScoreReason(antibody: Antibody, score: number): string {
    const reasons: string[] = []

    if (antibody.confidenceScore > 0.9) {
      reasons.push('very high confidence')
    } else if (antibody.confidenceScore > 0.8) {
      reasons.push('high confidence')
    }

    if (antibody.successRate > 0.9) {
      reasons.push('excellent success rate')
    } else if (antibody.successRate > 0.8) {
      reasons.push('good success rate')
    }

    if (antibody.timesApplied >= 5) {
      reasons.push('well-tested')
    } else if (antibody.timesApplied >= 2) {
      reasons.push('some usage history')
    } else {
      reasons.push('limited usage history')
    }

    const daysSinceLastUsed = (Date.now() - new Date(antibody.lastUsedAt).getTime()) / (1000 * 60 * 60 * 24)
    if (daysSinceLastUsed < 7) {
      reasons.push('recently used')
    }

    return reasons.join(', ') || 'basic antibody'
  }
}