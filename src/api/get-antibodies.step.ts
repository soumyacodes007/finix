import type { ApiRouteConfig } from 'motia'
import { z } from 'zod'

/**
 * API endpoint for antibody library access and management
 * Provides comprehensive antibody monitoring and analysis capabilities
 * Requirements: 7.1, 7.2
 */
export const config: ApiRouteConfig = {
  name: 'GetAntibodies',
  type: 'api',
  method: 'GET',
  path: '/antibodies',
  description: 'Retrieve antibody library with filtering, sorting, and analytics',
  flows: ['incident-management'],
  emits: [],

  responseSchema: {
    200: z.object({
      antibodies: z.array(z.object({
        antibodyId: z.string(),
        incidentSignature: z.string(),
        strategyCode: z.string(),
        confidenceScore: z.number(),
        timesApplied: z.number(),
        successRate: z.number(),
        avgRecoveryTimeMs: z.number(),
        createdAt: z.string(),
        lastUsedAt: z.string().optional(),
        createdBy: z.string().optional(),
        description: z.string().optional(),
        strategyType: z.enum(['MODEL_SWAP', 'TIMEOUT', 'RETRY', 'FALLBACK', 'PARAMETER']),
        isActive: z.boolean(),
        effectiveness: z.object({
          recentSuccessRate: z.number(),
          avgApplicationTime: z.number(),
          costSavings: z.number()
        })
      })),
      pagination: z.object({
        total: z.number(),
        offset: z.number(),
        limit: z.number(),
        hasMore: z.boolean()
      }),
      analytics: z.object({
        totalAntibodies: z.number(),
        activeAntibodies: z.number(),
        avgConfidence: z.number(),
        totalApplications: z.number(),
        overallSuccessRate: z.number(),
        strategyTypeDistribution: z.record(z.string(), z.number()),
        confidenceDistribution: z.object({
          high: z.number(), // >0.8
          medium: z.number(), // 0.5-0.8
          low: z.number() // <0.5
        }),
        recentActivity: z.object({
          applicationsLast24h: z.number(),
          newAntibodiesLast7d: z.number(),
          avgRecoveryTime: z.number()
        })
      }).optional()
    }),
    400: z.object({ error: z.string() }),
    500: z.object({ error: z.string() })
  }
}

export const handler = async (req: any, { logger, state }: any) => {
  // Parse and validate query parameters manually
  const query = req.query || {}
  const validatedQuery = {
    incidentSignature: query.incidentSignature,
    strategyType: query.strategyType ? (Array.isArray(query.strategyType) ? query.strategyType : [query.strategyType]) : undefined,
    confidenceRange: query.confidenceRange ? (typeof query.confidenceRange === 'string' ? JSON.parse(query.confidenceRange) : query.confidenceRange) : undefined,
    usageRange: query.usageRange ? (typeof query.usageRange === 'string' ? JSON.parse(query.usageRange) : query.usageRange) : undefined,
    successRateRange: query.successRateRange ? (typeof query.successRateRange === 'string' ? JSON.parse(query.successRateRange) : query.successRateRange) : undefined,
    createdDateRange: query.createdDateRange ? (typeof query.createdDateRange === 'string' ? JSON.parse(query.createdDateRange) : query.createdDateRange) : undefined,
    includeInactive: query.includeInactive !== undefined ? query.includeInactive === 'true' : false,
    includeAnalytics: query.includeAnalytics !== undefined ? query.includeAnalytics === 'true' : true,
    sortBy: query.sortBy || 'confidence',
    sortOrder: query.sortOrder || 'desc',
    offset: query.offset ? parseInt(query.offset) : 0,
    limit: query.limit ? parseInt(query.limit) : 100
  }

  const {
    incidentSignature, strategyType, confidenceRange, usageRange, successRateRange,
    createdDateRange, includeInactive, includeAnalytics, sortBy, sortOrder, offset, limit
  } = validatedQuery

  logger.info('Antibodies retrieval requested', {
    filters: { incidentSignature, strategyType, confidenceRange, usageRange },
    pagination: { offset, limit },
    sortBy, sortOrder, includeAnalytics
  })

  try {
    // Validate date range if provided
    if (createdDateRange) {
      const startDate = new Date(createdDateRange.start)
      const endDate = new Date(createdDateRange.end)
      
      if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
        return {
          status: 400,
          body: {
            error: 'Invalid date format in createdDateRange. Use ISO 8601 format'
          }
        }
      }
      
      if (startDate >= endDate) {
        return {
          status: 400,
          body: {
            error: 'Start date must be before end date in createdDateRange'
          }
        }
      }
    }

    // Validate confidence range
    if (confidenceRange && confidenceRange.min > confidenceRange.max) {
      return {
        status: 400,
        body: {
          error: 'Confidence range min must be less than or equal to max'
        }
      }
    }

    // Get all antibodies - use same logic as test endpoint that works
    const antibodiesGroup = await state.getGroup('antibodies') || {}
    let allAntibodies: any[] = []
    
    logger.info('Antibodies group debug', {
      groupType: Array.isArray(antibodiesGroup) ? 'array' : 'object',
      groupLength: Array.isArray(antibodiesGroup) ? antibodiesGroup.length : Object.keys(antibodiesGroup).length,
      groupKeys: Array.isArray(antibodiesGroup) ? 'array-indices' : Object.keys(antibodiesGroup)
    })
    
    // Handle both array and object formats - same logic as working test endpoint
    if (Array.isArray(antibodiesGroup)) {
      allAntibodies = antibodiesGroup
    } else {
      allAntibodies = Object.values(antibodiesGroup)
    }
    
    // Filter out any invalid entries
    allAntibodies = allAntibodies.filter(a => a && a.antibodyId)
    
    logger.info('Antibodies retrieved directly', {
      count: allAntibodies.length,
      antibodyIds: allAntibodies.map(a => a.antibodyId)
    })
    
    // Apply filters
    const filteredAntibodies = applyAntibodyFilters(allAntibodies, {
      incidentSignature,
      strategyType,
      confidenceRange,
      usageRange,
      successRateRange,
      createdDateRange,
      includeInactive
    })

    // Sort antibodies
    const sortedAntibodies = sortAntibodies(filteredAntibodies, sortBy, sortOrder)

    // Apply pagination
    const paginatedAntibodies = sortedAntibodies.slice(offset, offset + limit)

    // Enhance antibodies with additional data
    const enhancedAntibodies = await enhanceAntibodies(paginatedAntibodies, state, logger)

    // Calculate analytics if requested
    let analytics = undefined
    if (includeAnalytics) {
      analytics = calculateAntibodyAnalytics(filteredAntibodies)
    }

    const response = {
      antibodies: enhancedAntibodies,
      pagination: {
        total: filteredAntibodies.length,
        offset,
        limit,
        hasMore: offset + limit < filteredAntibodies.length
      },
      analytics
    }

    logger.info('Antibodies retrieved successfully', {
      totalAntibodies: allAntibodies.length,
      filteredAntibodies: filteredAntibodies.length,
      returnedAntibodies: enhancedAntibodies.length,
      includeAnalytics
    })

    return {
      status: 200,
      body: response
    }

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    
    logger.error('Failed to retrieve antibodies', {
      error: errorMessage,
      stack: error instanceof Error ? error.stack : undefined,
      query
    })

    return {
      status: 500,
      body: {
        error: 'Failed to retrieve antibodies',
        details: errorMessage
      }
    }
  }
}

/**
 * Get all antibodies from state management
 */
async function getAllAntibodies(state: any, logger: any): Promise<any[]> {
  try {
    const antibodiesGroup = await state.getGroup('antibodies') || {}
    
    logger.info('getAllAntibodies debug', {
      groupType: Array.isArray(antibodiesGroup) ? 'array' : 'object',
      groupLength: Array.isArray(antibodiesGroup) ? antibodiesGroup.length : Object.keys(antibodiesGroup).length,
      groupKeys: Array.isArray(antibodiesGroup) ? 'array-indices' : Object.keys(antibodiesGroup),
      firstItem: Array.isArray(antibodiesGroup) ? antibodiesGroup[0] : Object.values(antibodiesGroup)[0]
    })
    
    // Handle both array and object formats (state management may return either)
    let antibodies: any[] = []
    if (Array.isArray(antibodiesGroup)) {
      antibodies = antibodiesGroup
      logger.info('Using array format', { count: antibodies.length })
    } else {
      antibodies = Object.values(antibodiesGroup)
      logger.info('Using object format', { count: antibodies.length })
    }
    
    const filteredAntibodies = antibodies.filter(a => a && a.antibodyId)
    logger.info('Filtered antibodies', {
      originalCount: antibodies.length,
      filteredCount: filteredAntibodies.length,
      antibodyIds: filteredAntibodies.map(a => a.antibodyId)
    })
    
    return filteredAntibodies
  } catch (error) {
    logger.error('Failed to get antibodies from state', {
      error: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? error.stack : undefined
    })
    return []
  }
}

/**
 * Apply filters to antibody list
 */
function applyAntibodyFilters(antibodies: any[], filters: any): any[] {
  return antibodies.filter(antibody => {
    // Incident signature filter
    if (filters.incidentSignature && antibody.incidentSignature !== filters.incidentSignature) {
      return false
    }

    // Strategy type filter
    if (filters.strategyType) {
      const antibodyType = determineStrategyType(antibody.strategyCode)
      if (!filters.strategyType.includes(antibodyType)) {
        return false
      }
    }

    // Confidence range filter
    if (filters.confidenceRange) {
      if (antibody.confidenceScore < filters.confidenceRange.min || 
          antibody.confidenceScore > filters.confidenceRange.max) {
        return false
      }
    }

    // Usage range filter
    if (filters.usageRange) {
      if (filters.usageRange.minApplications && antibody.timesApplied < filters.usageRange.minApplications) {
        return false
      }
      if (filters.usageRange.maxApplications && antibody.timesApplied > filters.usageRange.maxApplications) {
        return false
      }
    }

    // Success rate range filter
    if (filters.successRateRange) {
      if (antibody.successRate < filters.successRateRange.min || 
          antibody.successRate > filters.successRateRange.max) {
        return false
      }
    }

    // Created date range filter
    if (filters.createdDateRange) {
      const createdAt = new Date(antibody.createdAt)
      const startDate = new Date(filters.createdDateRange.start)
      const endDate = new Date(filters.createdDateRange.end)
      
      if (createdAt < startDate || createdAt > endDate) {
        return false
      }
    }

    // Include inactive filter
    if (!filters.includeInactive) {
      const isActive = antibody.confidenceScore >= 0.5 && antibody.timesApplied > 0
      if (!isActive) {
        return false
      }
    }

    return true
  })
}

/**
 * Sort antibodies by specified criteria
 */
function sortAntibodies(antibodies: any[], sortBy: string, sortOrder: string): any[] {
  return antibodies.sort((a, b) => {
    let aValue: any
    let bValue: any

    switch (sortBy) {
      case 'confidence':
        aValue = a.confidenceScore
        bValue = b.confidenceScore
        break
      case 'usage':
        aValue = a.timesApplied
        bValue = b.timesApplied
        break
      case 'successRate':
        aValue = a.successRate
        bValue = b.successRate
        break
      case 'createdAt':
        aValue = new Date(a.createdAt).getTime()
        bValue = new Date(b.createdAt).getTime()
        break
      case 'lastUsed':
        aValue = a.lastUsedAt ? new Date(a.lastUsedAt).getTime() : 0
        bValue = b.lastUsedAt ? new Date(b.lastUsedAt).getTime() : 0
        break
      default:
        aValue = a.confidenceScore
        bValue = b.confidenceScore
    }

    if (sortOrder === 'asc') {
      return aValue - bValue
    } else {
      return bValue - aValue
    }
  })
}

/**
 * Enhance antibodies with additional calculated data
 */
async function enhanceAntibodies(antibodies: any[], state: any, logger: any): Promise<any[]> {
  return Promise.all(antibodies.map(async (antibody) => {
    try {
      // Determine strategy type
      const strategyType = determineStrategyType(antibody.strategyCode)
      
      // Calculate effectiveness metrics
      const effectiveness = await calculateAntibodyEffectiveness(antibody, state)
      
      // Determine if antibody is active
      const isActive = antibody.confidenceScore >= 0.5 && antibody.timesApplied > 0

      return {
        ...antibody,
        strategyType,
        isActive,
        effectiveness
      }
    } catch (error) {
      logger.error('Failed to enhance antibody', {
        antibodyId: antibody.antibodyId,
        error: error instanceof Error ? error.message : 'Unknown error'
      })
      
      return {
        ...antibody,
        strategyType: 'PARAMETER',
        isActive: false,
        effectiveness: {
          recentSuccessRate: 0,
          avgApplicationTime: 0,
          costSavings: 0
        }
      }
    }
  }))
}

/**
 * Calculate antibody analytics
 */
function calculateAntibodyAnalytics(antibodies: any[]): any {
  const totalAntibodies = antibodies.length
  const activeAntibodies = antibodies.filter(a => a.confidenceScore >= 0.5 && a.timesApplied > 0).length
  
  // Calculate average confidence
  const avgConfidence = totalAntibodies > 0 
    ? antibodies.reduce((sum, a) => sum + a.confidenceScore, 0) / totalAntibodies 
    : 0

  // Calculate total applications and overall success rate
  const totalApplications = antibodies.reduce((sum, a) => sum + a.timesApplied, 0)
  const weightedSuccessSum = antibodies.reduce((sum, a) => sum + (a.successRate * a.timesApplied), 0)
  const overallSuccessRate = totalApplications > 0 ? weightedSuccessSum / totalApplications : 0

  // Strategy type distribution
  const strategyTypeDistribution: Record<string, number> = {}
  antibodies.forEach(antibody => {
    const type = determineStrategyType(antibody.strategyCode)
    strategyTypeDistribution[type] = (strategyTypeDistribution[type] || 0) + 1
  })

  // Confidence distribution
  const confidenceDistribution = {
    high: antibodies.filter(a => a.confidenceScore > 0.8).length,
    medium: antibodies.filter(a => a.confidenceScore >= 0.5 && a.confidenceScore <= 0.8).length,
    low: antibodies.filter(a => a.confidenceScore < 0.5).length
  }

  // Recent activity (last 24h and 7d)
  const now = Date.now()
  const last24h = now - (24 * 60 * 60 * 1000)
  const last7d = now - (7 * 24 * 60 * 60 * 1000)

  const applicationsLast24h = antibodies.filter(a => 
    a.lastUsedAt && new Date(a.lastUsedAt).getTime() > last24h
  ).reduce((sum, a) => sum + a.timesApplied, 0)

  const newAntibodiesLast7d = antibodies.filter(a => 
    new Date(a.createdAt).getTime() > last7d
  ).length

  const avgRecoveryTime = totalAntibodies > 0
    ? antibodies.reduce((sum, a) => sum + a.avgRecoveryTimeMs, 0) / totalAntibodies
    : 0

  return {
    totalAntibodies,
    activeAntibodies,
    avgConfidence: Math.round(avgConfidence * 100) / 100,
    totalApplications,
    overallSuccessRate: Math.round(overallSuccessRate * 100) / 100,
    strategyTypeDistribution,
    confidenceDistribution,
    recentActivity: {
      applicationsLast24h,
      newAntibodiesLast7d,
      avgRecoveryTime: Math.round(avgRecoveryTime)
    }
  }
}

/**
 * Determine strategy type from antibody strategy code
 */
function determineStrategyType(strategyCode: string): 'MODEL_SWAP' | 'TIMEOUT_ADJUSTMENT' | 'RETRY_LOGIC' | 'FALLBACK_IMPLEMENTATION' | 'PARAMETER_TUNING' {
  try {
    const strategyData = JSON.parse(strategyCode)
    
    if (strategyData.model && strategyData.provider) {
      return 'MODEL_SWAP'
    } else if (strategyData.timeout !== undefined) {
      return 'TIMEOUT_ADJUSTMENT'
    } else if (strategyData.maxRetries !== undefined) {
      return 'RETRY_LOGIC'
    } else if (strategyData.fallbackModel) {
      return 'FALLBACK_IMPLEMENTATION'
    } else {
      return 'PARAMETER_TUNING'
    }
  } catch {
    return 'PARAMETER_TUNING'
  }
}

/**
 * Calculate antibody effectiveness metrics
 */
async function calculateAntibodyEffectiveness(antibody: any, state: any): Promise<any> {
  try {
    // In a real implementation, this would analyze recent applications
    // For now, we'll calculate based on available data
    
    const recentSuccessRate = antibody.successRate // Simplified
    const avgApplicationTime = antibody.avgRecoveryTimeMs
    
    // Estimate cost savings based on applications and average incident cost
    const avgIncidentCost = 10.0 // $10 average per incident
    const costSavings = antibody.timesApplied * avgIncidentCost * antibody.successRate

    return {
      recentSuccessRate: Math.round(recentSuccessRate * 100) / 100,
      avgApplicationTime: Math.round(avgApplicationTime),
      costSavings: Math.round(costSavings * 100) / 100
    }
  } catch {
    return {
      recentSuccessRate: 0,
      avgApplicationTime: 0,
      costSavings: 0
    }
  }
}