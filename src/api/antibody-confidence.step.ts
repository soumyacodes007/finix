import type { ApiRouteConfig } from 'motia'
import { z } from 'zod'

/**
 * API endpoint for antibody confidence management
 * Provides manual confidence adjustment and antibody tuning capabilities
 * Requirements: 7.1, 7.2
 */
export const config: ApiRouteConfig = {
  name: 'AntibodyConfidence',
  type: 'api',
  method: 'PUT',
  path: '/antibodies/:antibodyId/confidence',
  description: 'Manually adjust antibody confidence score and effectiveness parameters',
  emits: ['antibody-confidence-updated'],
  bodySchema: z.object({
    confidenceScore: z.number().min(0).max(1),
    reason: z.string().min(10).max(500),
    adjustmentType: z.enum(['manual_review', 'performance_analysis', 'incident_feedback', 'expert_override']),
    supportingData: z.object({
      recentApplications: z.number().min(0).optional(),
      observedSuccessRate: z.number().min(0).max(1).optional(),
      performanceMetrics: z.record(z.string(), z.any()).optional(),
      expertNotes: z.string().max(1000).optional()
    }).optional(),
    updatedBy: z.string().min(1).max(100),
    metadata: z.record(z.string(), z.string()).optional()
  }),
  responseSchema: {
    200: z.object({
      antibodyId: z.string(),
      previousConfidence: z.number(),
      newConfidence: z.number(),
      confidenceChange: z.number(),
      updatedAt: z.string(),
      reason: z.string(),
      adjustmentType: z.string(),
      updatedBy: z.string(),
      effectivenessImpact: z.object({
        applicabilityChange: z.enum(['increased', 'decreased', 'unchanged']),
        expectedUsageChange: z.string(),
        riskAssessment: z.enum(['low', 'medium', 'high'])
      })
    }),
    404: z.object({ error: z.string() }),
    400: z.object({ error: z.string() }),
    500: z.object({ error: z.string() })
  }
}

export const handler = async (req: any, { logger, state, emit }: any) => {
  const { antibodyId } = req.pathParams || req.params || {}
  const { confidenceScore, reason, adjustmentType, supportingData, updatedBy, metadata } = req.body

  logger.info('Antibody confidence adjustment requested', {
    antibodyId,
    newConfidence: confidenceScore,
    adjustmentType,
    updatedBy
  })

  try {
    // Get existing antibody
    const antibody = await state.get('antibodies', antibodyId)
    if (!antibody) {
      return {
        status: 404,
        body: {
          error: `Antibody not found: ${antibodyId}`
        }
      }
    }

    const previousConfidence = antibody.confidenceScore
    const confidenceChange = confidenceScore - previousConfidence

    // Validate confidence change
    if (Math.abs(confidenceChange) > 0.5) {
      logger.warn('Large confidence change detected', {
        antibodyId,
        previousConfidence,
        newConfidence: confidenceScore,
        change: confidenceChange
      })
    }

    // Update antibody confidence
    const updatedAt = new Date().toISOString()
    
    antibody.confidenceScore = confidenceScore
    antibody.lastUpdated = updatedAt
    antibody.updatedBy = updatedBy

    // Add confidence evolution entry
    if (!antibody.confidenceEvolution) {
      antibody.confidenceEvolution = []
    }

    antibody.confidenceEvolution.push({
      timestamp: updatedAt,
      previousConfidence,
      newConfidence: confidenceScore,
      change: confidenceChange,
      reason,
      adjustmentType,
      updatedBy,
      supportingData: supportingData || {},
      metadata: metadata || {}
    })

    // Update supporting metrics if provided
    if (supportingData) {
      if (supportingData.recentApplications !== undefined) {
        antibody.timesApplied = supportingData.recentApplications
      }
      if (supportingData.observedSuccessRate !== undefined) {
        antibody.successRate = supportingData.observedSuccessRate
      }
    }

    // Store updated antibody
    await state.set('antibodies', antibodyId, antibody)

    // Calculate effectiveness impact
    const effectivenessImpact = calculateEffectivenessImpact(
      previousConfidence,
      confidenceScore,
      antibody
    )

    // Log confidence adjustment for audit trail
    await logConfidenceAdjustment(
      antibodyId,
      previousConfidence,
      confidenceScore,
      reason,
      adjustmentType,
      updatedBy,
      state,
      logger
    )

    // Emit confidence updated event
    await emit({
      topic: 'antibody-confidence-updated',
      data: {
        antibodyId,
        previousConfidence,
        newConfidence: confidenceScore,
        confidenceChange,
        adjustmentType,
        updatedBy,
        updatedAt,
        effectivenessImpact
      }
    })

    logger.info('Antibody confidence updated successfully', {
      antibodyId,
      previousConfidence,
      newConfidence: confidenceScore,
      confidenceChange,
      updatedBy
    })

    return {
      status: 200,
      body: {
        antibodyId,
        previousConfidence,
        newConfidence: confidenceScore,
        confidenceChange: Math.round(confidenceChange * 1000) / 1000,
        updatedAt,
        reason,
        adjustmentType,
        updatedBy,
        effectivenessImpact
      }
    }

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    
    logger.error('Failed to update antibody confidence', {
      antibodyId,
      error: errorMessage,
      stack: error instanceof Error ? error.stack : undefined
    })

    return {
      status: 500,
      body: {
        error: 'Failed to update antibody confidence',
        details: errorMessage
      }
    }
  }
}

/**
 * Calculate effectiveness impact of confidence change
 */
function calculateEffectivenessImpact(
  previousConfidence: number,
  newConfidence: number,
  antibody: any
): any {
  const confidenceChange = newConfidence - previousConfidence
  const applicabilityThreshold = 0.8 // Threshold for antibody application

  let applicabilityChange: 'increased' | 'decreased' | 'unchanged'
  let expectedUsageChange: string
  let riskAssessment: 'low' | 'medium' | 'high'

  // Determine applicability change
  if (previousConfidence < applicabilityThreshold && newConfidence >= applicabilityThreshold) {
    applicabilityChange = 'increased'
    expectedUsageChange = 'Antibody will now be automatically applied to matching incidents'
  } else if (previousConfidence >= applicabilityThreshold && newConfidence < applicabilityThreshold) {
    applicabilityChange = 'decreased'
    expectedUsageChange = 'Antibody will no longer be automatically applied'
  } else if (Math.abs(confidenceChange) > 0.1) {
    applicabilityChange = confidenceChange > 0 ? 'increased' : 'decreased'
    expectedUsageChange = confidenceChange > 0 
      ? 'Higher priority in antibody selection'
      : 'Lower priority in antibody selection'
  } else {
    applicabilityChange = 'unchanged'
    expectedUsageChange = 'No significant change in usage pattern expected'
  }

  // Assess risk based on confidence change magnitude and antibody usage
  if (Math.abs(confidenceChange) > 0.3) {
    riskAssessment = 'high'
  } else if (Math.abs(confidenceChange) > 0.15 || antibody.timesApplied > 10) {
    riskAssessment = 'medium'
  } else {
    riskAssessment = 'low'
  }

  return {
    applicabilityChange,
    expectedUsageChange,
    riskAssessment
  }
}

/**
 * Log confidence adjustment for audit trail
 */
async function logConfidenceAdjustment(
  antibodyId: string,
  previousConfidence: number,
  newConfidence: number,
  reason: string,
  adjustmentType: string,
  updatedBy: string,
  state: any,
  logger: any
): Promise<void> {
  try {
    const auditEntry = {
      auditId: `confidence-adj-${antibodyId}-${Date.now()}`,
      antibodyId,
      action: 'confidence_adjustment',
      timestamp: new Date().toISOString(),
      details: {
        previousConfidence,
        newConfidence,
        confidenceChange: newConfidence - previousConfidence,
        reason,
        adjustmentType,
        updatedBy
      }
    }

    await state.set('antibody-audit', auditEntry.auditId, auditEntry)

    logger.info('Confidence adjustment logged for audit', {
      auditId: auditEntry.auditId,
      antibodyId,
      adjustmentType
    })

  } catch (error) {
    logger.error('Failed to log confidence adjustment', {
      antibodyId,
      error: error instanceof Error ? error.message : 'Unknown error'
    })
    // Don't throw - audit logging failure shouldn't block the main operation
  }
}