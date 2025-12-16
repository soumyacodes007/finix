import type { Antibody, AntibodyMatch } from '../../types/antibody.js'
import type { RepairStrategy } from '../../types/repair-strategy.js'

/**
 * Antibody Manager Service
 * Handles storage, retrieval, and management of learned repair strategies (antibodies)
 * Implements Requirements 7.1, 7.2, 7.3, 7.4
 */
export class AntibodyManager {
  private state: any
  private logger: any

  constructor(state: any, logger: any) {
    this.state = state
    this.logger = logger
  }

  /**
   * Stores a successful repair strategy as an antibody
   * Implements Requirement 7.1: Store strategy as antibody with incident signature, strategy code, and confidence score
   */
  async storeAntibody(
    incidentSignature: string,
    winningStrategy: RepairStrategy,
    recoveryTimeMs: number,
    initialConfidence: number = 0.85
  ): Promise<Antibody> {
    try {
      const antibodyId = `antibody-${incidentSignature}-${Date.now()}`
      
      const antibody: Antibody = {
        antibodyId,
        incidentSignature,
        strategyCode: winningStrategy.patchCode,
        confidenceScore: initialConfidence,
        timesApplied: 0,
        successRate: 1.0, // Start with 100% success rate
        avgRecoveryTimeMs: recoveryTimeMs,
        createdAt: new Date().toISOString(),
        lastUsedAt: new Date().toISOString()
      }

      await this.state.set('antibodies', antibodyId, antibody)

      this.logger.info('Antibody stored successfully', {
        antibodyId,
        incidentSignature,
        strategyType: winningStrategy.type,
        confidenceScore: initialConfidence,
        recoveryTimeMs
      })

      return antibody

    } catch (error) {
      this.logger.error('Failed to store antibody', {
        incidentSignature,
        strategyId: winningStrategy.strategyId,
        error: error instanceof Error ? error.message : 'Unknown error'
      })
      throw error
    }
  }

  /**
   * Searches for matching antibodies by incident signature
   * Implements Requirement 7.2: Check antibody store for matching incident signatures
   */
  async findMatchingAntibody(incidentSignature: string): Promise<AntibodyMatch> {
    try {
      this.logger.info('Searching for matching antibody', { incidentSignature })

      // Get all antibodies and filter by signature
      const allAntibodies = await this.getAllAntibodies()
      const matchingAntibodies = allAntibodies.filter(
        antibody => antibody.incidentSignature === incidentSignature
      )

      if (matchingAntibodies.length === 0) {
        this.logger.info('No matching antibody found', { incidentSignature })
        return {
          found: false,
          confidenceThreshold: 0.80
        }
      }

      // Select the antibody with the highest confidence score
      const bestAntibody = matchingAntibodies.reduce((best, current) => 
        current.confidenceScore > best.confidenceScore ? current : best
      )

      this.logger.info('Matching antibody found', {
        incidentSignature,
        antibodyId: bestAntibody.antibodyId,
        confidenceScore: bestAntibody.confidenceScore,
        timesApplied: bestAntibody.timesApplied,
        successRate: bestAntibody.successRate
      })

      return {
        found: true,
        antibody: bestAntibody,
        confidenceThreshold: 0.80
      }

    } catch (error) {
      this.logger.error('Failed to find matching antibody', {
        incidentSignature,
        error: error instanceof Error ? error.message : 'Unknown error'
      })
      
      return {
        found: false,
        confidenceThreshold: 0.80
      }
    }
  }

  /**
   * Checks if an antibody meets the confidence threshold for direct application
   * Implements Requirement 7.3: Apply antibody directly if confidence > 0.80
   */
  isAntibodyApplicable(antibody: Antibody, confidenceThreshold: number = 0.80): boolean {
    const isApplicable = antibody.confidenceScore > confidenceThreshold
    
    this.logger.info('Antibody applicability check', {
      antibodyId: antibody.antibodyId,
      confidenceScore: antibody.confidenceScore,
      confidenceThreshold,
      isApplicable,
      timesApplied: antibody.timesApplied,
      successRate: antibody.successRate
    })

    return isApplicable
  }

  /**
   * Updates antibody usage statistics after application
   * Implements Requirement 7.4: Increment usage counters and update success rates
   */
  async updateAntibodyUsage(
    antibodyId: string,
    wasSuccessful: boolean,
    recoveryTimeMs: number
  ): Promise<Antibody> {
    try {
      const antibody = await this.state.get('antibodies', antibodyId)
      if (!antibody) {
        throw new Error(`Antibody not found: ${antibodyId}`)
      }

      // Update usage statistics
      const newTimesApplied = antibody.timesApplied + 1
      const totalSuccesses = Math.round(antibody.successRate * antibody.timesApplied) + (wasSuccessful ? 1 : 0)
      const newSuccessRate = totalSuccesses / newTimesApplied

      // Update average recovery time (weighted average)
      const newAvgRecoveryTime = (
        (antibody.avgRecoveryTimeMs * antibody.timesApplied) + recoveryTimeMs
      ) / newTimesApplied

      // Update confidence score based on success rate and usage
      const newConfidenceScore = this.calculateUpdatedConfidence(
        antibody.confidenceScore,
        newSuccessRate,
        newTimesApplied,
        wasSuccessful
      )

      const updatedAntibody: Antibody = {
        ...antibody,
        timesApplied: newTimesApplied,
        successRate: newSuccessRate,
        avgRecoveryTimeMs: newAvgRecoveryTime,
        confidenceScore: newConfidenceScore,
        lastUsedAt: new Date().toISOString()
      }

      await this.state.set('antibodies', antibodyId, updatedAntibody)

      this.logger.info('Antibody usage updated', {
        antibodyId,
        wasSuccessful,
        recoveryTimeMs,
        newTimesApplied,
        newSuccessRate,
        newConfidenceScore,
        newAvgRecoveryTime
      })

      return updatedAntibody

    } catch (error) {
      this.logger.error('Failed to update antibody usage', {
        antibodyId,
        wasSuccessful,
        error: error instanceof Error ? error.message : 'Unknown error'
      })
      throw error
    }
  }

  /**
   * Retrieves all antibodies from storage
   */
  async getAllAntibodies(): Promise<Antibody[]> {
    try {
      // In a real implementation, this would efficiently query the state store
      // For now, we'll simulate getting all antibodies
      const antibodyKeys = await this.getAntibodyKeys()
      const antibodies: Antibody[] = []

      for (const key of antibodyKeys) {
        const antibody = await this.state.get('antibodies', key)
        if (antibody) {
          antibodies.push(antibody)
        }
      }

      return antibodies

    } catch (error) {
      this.logger.error('Failed to retrieve all antibodies', {
        error: error instanceof Error ? error.message : 'Unknown error'
      })
      return []
    }
  }

  /**
   * Gets antibody statistics for monitoring and reporting
   */
  async getAntibodyStatistics(): Promise<{
    totalAntibodies: number
    highConfidenceAntibodies: number
    averageConfidence: number
    totalApplications: number
    overallSuccessRate: number
  }> {
    try {
      const antibodies = await this.getAllAntibodies()
      
      if (antibodies.length === 0) {
        return {
          totalAntibodies: 0,
          highConfidenceAntibodies: 0,
          averageConfidence: 0,
          totalApplications: 0,
          overallSuccessRate: 0
        }
      }

      const highConfidenceAntibodies = antibodies.filter(a => a.confidenceScore > 0.80).length
      const averageConfidence = antibodies.reduce((sum, a) => sum + a.confidenceScore, 0) / antibodies.length
      const totalApplications = antibodies.reduce((sum, a) => sum + a.timesApplied, 0)
      const totalSuccesses = antibodies.reduce((sum, a) => sum + (a.successRate * a.timesApplied), 0)
      const overallSuccessRate = totalApplications > 0 ? totalSuccesses / totalApplications : 0

      return {
        totalAntibodies: antibodies.length,
        highConfidenceAntibodies,
        averageConfidence,
        totalApplications,
        overallSuccessRate
      }

    } catch (error) {
      this.logger.error('Failed to get antibody statistics', {
        error: error instanceof Error ? error.message : 'Unknown error'
      })
      
      return {
        totalAntibodies: 0,
        highConfidenceAntibodies: 0,
        averageConfidence: 0,
        totalApplications: 0,
        overallSuccessRate: 0
      }
    }
  }

  /**
   * Removes low-confidence antibodies that are no longer effective
   */
  async cleanupLowConfidenceAntibodies(confidenceThreshold: number = 0.30): Promise<number> {
    try {
      const antibodies = await this.getAllAntibodies()
      const lowConfidenceAntibodies = antibodies.filter(
        a => a.confidenceScore < confidenceThreshold && a.timesApplied >= 5
      )

      let removedCount = 0
      for (const antibody of lowConfidenceAntibodies) {
        await this.state.delete('antibodies', antibody.antibodyId)
        removedCount++
        
        this.logger.info('Low-confidence antibody removed', {
          antibodyId: antibody.antibodyId,
          confidenceScore: antibody.confidenceScore,
          timesApplied: antibody.timesApplied,
          successRate: antibody.successRate
        })
      }

      this.logger.info('Antibody cleanup completed', {
        removedCount,
        confidenceThreshold,
        totalAntibodies: antibodies.length
      })

      return removedCount

    } catch (error) {
      this.logger.error('Failed to cleanup low-confidence antibodies', {
        error: error instanceof Error ? error.message : 'Unknown error'
      })
      return 0
    }
  }

  /**
   * Calculates updated confidence score based on usage and success
   */
  private calculateUpdatedConfidence(
    currentConfidence: number,
    successRate: number,
    timesApplied: number,
    wasSuccessful: boolean
  ): number {
    // Base confidence adjustment based on success rate
    let newConfidence = successRate * 0.9 + currentConfidence * 0.1

    // Boost confidence for consistent success
    if (successRate > 0.9 && timesApplied >= 3) {
      newConfidence = Math.min(0.95, newConfidence + 0.05)
    }

    // Penalize for recent failures
    if (!wasSuccessful && timesApplied >= 2) {
      newConfidence = Math.max(0.1, newConfidence - 0.1)
    }

    // Ensure confidence stays within bounds
    return Math.max(0.1, Math.min(0.95, newConfidence))
  }

  /**
   * Gets all antibody keys from state store
   * In a real implementation, this would use state store query capabilities
   */
  private async getAntibodyKeys(): Promise<string[]> {
    // This is a placeholder - in a real implementation, the state store
    // would provide a way to list all keys in a group
    // For now, we'll return an empty array and rely on direct key access
    return []
  }
}