import type { ApiRouteConfig } from 'motia'
import { z } from 'zod'

/**
 * API endpoint for incident statistics and metrics
 * Provides comprehensive incident analytics and system health metrics
 * Requirements: 2.1, 10.5
 */
export const config: ApiRouteConfig = {
  name: 'IncidentStatistics',
  type: 'api',
  method: 'GET',
  path: '/incidents/statistics',
  description: 'Get comprehensive incident statistics and system health metrics',
  emits: [],
  queryParams: [
    { name: 'timeRange', description: 'Time range for statistics (1h, 24h, 7d, 30d, 90d)' },
    { name: 'groupBy', description: 'Group results by (hour, day, week)' },
    { name: 'includeBreakdown', description: 'Include detailed breakdown by error type and resolution method' }
  ],
  responseSchema: {
    200: z.object({
      summary: z.object({
        totalIncidents: z.number(),
        activeIncidents: z.number(),
        resolvedIncidents: z.number(),
        escalatedIncidents: z.number(),
        avgResolutionTime: z.number(),
        systemHealthScore: z.number(),
        mttr: z.number(), // Mean Time To Resolution
        mtbf: z.number()  // Mean Time Between Failures
      }),
      trends: z.object({
        incidentRate: z.array(z.object({
          timestamp: z.string(),
          count: z.number(),
          resolved: z.number(),
          escalated: z.number()
        })),
        resolutionTimes: z.array(z.object({
          timestamp: z.string(),
          avgTime: z.number(),
          medianTime: z.number()
        })),
        errorTypes: z.array(z.object({
          timestamp: z.string(),
          rateLimit: z.number(),
          timeout: z.number(),
          budget: z.number()
        }))
      }),
      breakdown: z.object({
        byErrorType: z.record(z.string(), z.object({
          count: z.number(),
          percentage: z.number(),
          avgResolutionTime: z.number(),
          trend: z.enum(['increasing', 'decreasing', 'stable'])
        })),
        byResolutionMethod: z.record(z.string(), z.object({
          count: z.number(),
          percentage: z.number(),
          avgTime: z.number(),
          successRate: z.number()
        })),
        byWorkflowType: z.record(z.string(), z.object({
          incidents: z.number(),
          affectedWorkflows: z.number(),
          costImpact: z.number()
        }))
      }),
      costImpact: z.object({
        totalSaved: z.number(),
        totalPrevented: z.number(),
        avgSavingsPerIncident: z.number(),
        roi: z.number() // Return on Investment
      }),
      projections: z.object({
        nextHourIncidents: z.number(),
        next24HourIncidents: z.number(),
        weeklyTrend: z.enum(['improving', 'stable', 'degrading']),
        riskLevel: z.enum(['low', 'medium', 'high', 'critical'])
      }).optional(),
      comparisons: z.object({
        previousPeriod: z.object({
          incidentChange: z.number(),
          resolutionTimeChange: z.number(),
          costSavingsChange: z.number()
        }),
        baseline: z.object({
          incidentRateVsBaseline: z.number(),
          resolutionTimeVsBaseline: z.number(),
          systemHealthVsBaseline: z.number()
        })
      }).optional()
    }),
    400: z.object({ error: z.string() }),
    500: z.object({ error: z.string() })
  }
}

export const handler = async (req: any, { logger, state }: any) => {
  const { timeRange, groupBy, includeProjections, includeComparisons } = req.query || {}

  logger.info('Incident statistics requested', {
    timeRange,
    groupBy,
    includeProjections,
    includeComparisons
  })

  try {
    // Calculate time range boundaries
    const timeRangeBoundaries = calculateTimeRange(timeRange)
    
    // Get all incidents within time range
    const incidents = await getIncidentsInTimeRange(timeRangeBoundaries, state, logger)
    
    // Calculate summary statistics
    const summary = calculateSummaryStatistics(incidents, timeRangeBoundaries)
    
    // Calculate trends
    const trends = calculateTrends(incidents, groupBy, timeRangeBoundaries)
    
    // Calculate breakdowns
    const breakdown = calculateBreakdowns(incidents)
    
    // Calculate cost impact
    const costImpact = calculateCostImpact(incidents)
    
    // Build response
    const response: any = {
      summary,
      trends,
      breakdown,
      costImpact
    }

    // Add projections if requested
    if (includeProjections) {
      response.projections = calculateProjections(incidents, trends)
    }

    // Add comparisons if requested
    if (includeComparisons) {
      response.comparisons = await calculateComparisons(
        incidents,
        timeRangeBoundaries,
        state,
        logger
      )
    }

    logger.info('Incident statistics calculated successfully', {
      timeRange,
      totalIncidents: summary.totalIncidents,
      activeIncidents: summary.activeIncidents,
      systemHealthScore: summary.systemHealthScore
    })

    return {
      status: 200,
      body: response
    }

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    
    logger.error('Failed to calculate incident statistics', {
      error: errorMessage,
      stack: error instanceof Error ? error.stack : undefined,
      timeRange,
      groupBy
    })

    return {
      status: 500,
      body: {
        error: 'Failed to calculate incident statistics',
        details: errorMessage
      }
    }
  }
}

/**
 * Calculate time range boundaries
 */
function calculateTimeRange(timeRange: string): { start: Date; end: Date } {
  const now = new Date()
  const end = new Date(now)
  let start: Date

  switch (timeRange) {
    case '1h':
      start = new Date(now.getTime() - 60 * 60 * 1000)
      break
    case '24h':
      start = new Date(now.getTime() - 24 * 60 * 60 * 1000)
      break
    case '7d':
      start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
      break
    case '30d':
      start = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
      break
    case '90d':
      start = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000)
      break
    default:
      start = new Date(now.getTime() - 24 * 60 * 60 * 1000)
  }

  return { start, end }
}

/**
 * Get incidents within time range
 */
async function getIncidentsInTimeRange(
  timeRange: { start: Date; end: Date },
  state: any,
  logger: any
): Promise<any[]> {
  try {
    const allIncidents = await state.getGroup('incidents') || {}
    
    return Object.values(allIncidents).filter((incident: any) => {
      const detectedAt = new Date(incident.detectedAt)
      return detectedAt >= timeRange.start && detectedAt <= timeRange.end
    })
  } catch (error) {
    logger.error('Failed to get incidents in time range', {
      error: error instanceof Error ? error.message : 'Unknown error'
    })
    return []
  }
}

/**
 * Calculate summary statistics
 */
function calculateSummaryStatistics(
  incidents: any[],
  timeRange: { start: Date; end: Date }
): any {
  const totalIncidents = incidents.length
  const activeIncidents = incidents.filter(i => ['DETECTED', 'RACING'].includes(i.status)).length
  const resolvedIncidents = incidents.filter(i => i.status === 'RESOLVED').length
  const escalatedIncidents = incidents.filter(i => i.status === 'ESCALATED').length

  // Calculate average resolution time
  const resolvedWithTime = incidents.filter(i => i.resolvedAt && i.detectedAt)
  const totalResolutionTime = resolvedWithTime.reduce((sum, incident) => {
    const detected = new Date(incident.detectedAt).getTime()
    const resolved = new Date(incident.resolvedAt).getTime()
    return sum + (resolved - detected)
  }, 0)
  const avgResolutionTime = resolvedWithTime.length > 0 ? totalResolutionTime / resolvedWithTime.length : 0

  // Calculate MTTR (Mean Time To Resolution)
  const mttr = avgResolutionTime

  // Calculate MTBF (Mean Time Between Failures)
  const timeRangeMs = timeRange.end.getTime() - timeRange.start.getTime()
  const mtbf = totalIncidents > 0 ? timeRangeMs / totalIncidents : timeRangeMs

  // Calculate system health score (0-100)
  const resolutionRate = totalIncidents > 0 ? resolvedIncidents / totalIncidents : 1
  const escalationRate = totalIncidents > 0 ? escalatedIncidents / totalIncidents : 0
  const systemHealthScore = Math.round((resolutionRate * 0.7 + (1 - escalationRate) * 0.3) * 100)

  return {
    totalIncidents,
    activeIncidents,
    resolvedIncidents,
    escalatedIncidents,
    avgResolutionTime: Math.round(avgResolutionTime),
    systemHealthScore,
    mttr: Math.round(mttr),
    mtbf: Math.round(mtbf)
  }
}

/**
 * Calculate trends over time
 */
function calculateTrends(
  incidents: any[],
  groupBy: string,
  timeRange: { start: Date; end: Date }
): any {
  const buckets = createTimeBuckets(timeRange, groupBy)
  
  // Initialize trend data
  const incidentRate = buckets.map(bucket => ({
    timestamp: bucket.toISOString(),
    count: 0,
    resolved: 0,
    escalated: 0
  }))

  const resolutionTimes = buckets.map(bucket => ({
    timestamp: bucket.toISOString(),
    avgTime: 0,
    medianTime: 0
  }))

  const errorTypes = buckets.map(bucket => ({
    timestamp: bucket.toISOString(),
    rateLimit: 0,
    timeout: 0,
    budget: 0
  }))

  // Populate trend data
  incidents.forEach(incident => {
    const detectedAt = new Date(incident.detectedAt)
    const bucketIndex = findBucketIndex(detectedAt, buckets, groupBy)
    
    if (bucketIndex >= 0) {
      // Incident rate
      incidentRate[bucketIndex].count++
      if (incident.status === 'RESOLVED') {
        incidentRate[bucketIndex].resolved++
      } else if (incident.status === 'ESCALATED') {
        incidentRate[bucketIndex].escalated++
      }

      // Error types
      switch (incident.errorType) {
        case 'RATE_LIMIT_ERROR':
          errorTypes[bucketIndex].rateLimit++
          break
        case 'TIMEOUT_ERROR':
          errorTypes[bucketIndex].timeout++
          break
        case 'BUDGET_EXCEEDED':
          errorTypes[bucketIndex].budget++
          break
      }
    }
  })

  // Calculate resolution times for each bucket
  buckets.forEach((bucket, index) => {
    const bucketIncidents = incidents.filter(incident => {
      const detectedAt = new Date(incident.detectedAt)
      return findBucketIndex(detectedAt, buckets, groupBy) === index && 
             incident.resolvedAt && incident.detectedAt
    })

    if (bucketIncidents.length > 0) {
      const resolutionTimes_ms = bucketIncidents.map(incident => {
        const detected = new Date(incident.detectedAt).getTime()
        const resolved = new Date(incident.resolvedAt).getTime()
        return resolved - detected
      })

      const avgTime = resolutionTimes_ms.reduce((sum, time) => sum + time, 0) / resolutionTimes_ms.length
      const sortedTimes = resolutionTimes_ms.sort((a, b) => a - b)
      const medianTime = sortedTimes[Math.floor(sortedTimes.length / 2)]

      resolutionTimes[index].avgTime = Math.round(avgTime)
      resolutionTimes[index].medianTime = Math.round(medianTime)
    }
  })

  return {
    incidentRate,
    resolutionTimes,
    errorTypes
  }
}

/**
 * Calculate breakdowns by various dimensions
 */
function calculateBreakdowns(incidents: any[]): any {
  const totalIncidents = incidents.length

  // By error type
  const errorTypeCounts: Record<string, any> = {}
  incidents.forEach(incident => {
    const errorType = incident.errorType
    if (!errorTypeCounts[errorType]) {
      errorTypeCounts[errorType] = {
        count: 0,
        resolutionTimes: []
      }
    }
    errorTypeCounts[errorType].count++
    
    if (incident.resolvedAt && incident.detectedAt) {
      const resolutionTime = new Date(incident.resolvedAt).getTime() - new Date(incident.detectedAt).getTime()
      errorTypeCounts[errorType].resolutionTimes.push(resolutionTime)
    }
  })

  const byErrorType: Record<string, any> = {}
  Object.entries(errorTypeCounts).forEach(([errorType, data]) => {
    const avgResolutionTime = data.resolutionTimes.length > 0
      ? data.resolutionTimes.reduce((sum: number, time: number) => sum + time, 0) / data.resolutionTimes.length
      : 0

    byErrorType[errorType] = {
      count: data.count,
      percentage: Math.round((data.count / totalIncidents) * 100),
      avgResolutionTime: Math.round(avgResolutionTime),
      trend: 'stable' // Simplified - would need historical data for real trend
    }
  })

  // By resolution method
  const resolutionMethodCounts: Record<string, any> = {}
  incidents.forEach(incident => {
    if (incident.resolutionMethod) {
      const method = incident.resolutionMethod
      if (!resolutionMethodCounts[method]) {
        resolutionMethodCounts[method] = {
          count: 0,
          resolutionTimes: [],
          successes: 0
        }
      }
      resolutionMethodCounts[method].count++
      
      if (incident.status === 'RESOLVED') {
        resolutionMethodCounts[method].successes++
      }
      
      if (incident.resolvedAt && incident.detectedAt) {
        const resolutionTime = new Date(incident.resolvedAt).getTime() - new Date(incident.detectedAt).getTime()
        resolutionMethodCounts[method].resolutionTimes.push(resolutionTime)
      }
    }
  })

  const byResolutionMethod: Record<string, any> = {}
  Object.entries(resolutionMethodCounts).forEach(([method, data]) => {
    const avgTime = data.resolutionTimes.length > 0
      ? data.resolutionTimes.reduce((sum: number, time: number) => sum + time, 0) / data.resolutionTimes.length
      : 0

    byResolutionMethod[method] = {
      count: data.count,
      percentage: Math.round((data.count / totalIncidents) * 100),
      avgTime: Math.round(avgTime),
      successRate: data.count > 0 ? Math.round((data.successes / data.count) * 100) / 100 : 0
    }
  })

  // By workflow type
  const workflowTypeCounts: Record<string, any> = {}
  incidents.forEach(incident => {
    const workflowType = incident.affectedWorkflowType
    if (!workflowTypeCounts[workflowType]) {
      workflowTypeCounts[workflowType] = {
        incidents: 0,
        affectedWorkflows: 0,
        costImpact: 0
      }
    }
    workflowTypeCounts[workflowType].incidents++
    workflowTypeCounts[workflowType].affectedWorkflows += incident.affectedWorkflowIds?.length || 0
    workflowTypeCounts[workflowType].costImpact += (incident.costSaved || 0) + (incident.costPrevented || 0)
  })

  return {
    byErrorType,
    byResolutionMethod,
    byWorkflowType: workflowTypeCounts
  }
}

/**
 * Calculate cost impact metrics
 */
function calculateCostImpact(incidents: any[]): any {
  const totalSaved = incidents.reduce((sum, i) => sum + (i.costSaved || 0), 0)
  const totalPrevented = incidents.reduce((sum, i) => sum + (i.costPrevented || 0), 0)
  const avgSavingsPerIncident = incidents.length > 0 ? (totalSaved + totalPrevented) / incidents.length : 0
  
  // Calculate ROI (assuming system operational cost)
  const estimatedSystemCost = 100 // $100/day operational cost estimate
  const totalSavings = totalSaved + totalPrevented
  const roi = estimatedSystemCost > 0 ? (totalSavings / estimatedSystemCost) - 1 : 0

  return {
    totalSaved: Math.round(totalSaved * 100) / 100,
    totalPrevented: Math.round(totalPrevented * 100) / 100,
    avgSavingsPerIncident: Math.round(avgSavingsPerIncident * 100) / 100,
    roi: Math.round(roi * 100) / 100
  }
}

/**
 * Calculate projections based on trends
 */
function calculateProjections(incidents: any[], trends: any): any {
  // Simple projection based on recent trend
  const recentIncidents = trends.incidentRate.slice(-3) // Last 3 data points
  const avgRecentRate = recentIncidents.reduce((sum: number, point: any) => sum + point.count, 0) / recentIncidents.length

  return {
    nextHourIncidents: Math.round(avgRecentRate),
    next24HourIncidents: Math.round(avgRecentRate * 24),
    weeklyTrend: avgRecentRate > 2 ? 'degrading' : avgRecentRate < 1 ? 'improving' : 'stable',
    riskLevel: avgRecentRate > 5 ? 'critical' : avgRecentRate > 3 ? 'high' : avgRecentRate > 1 ? 'medium' : 'low'
  }
}

/**
 * Calculate comparisons with previous periods
 */
async function calculateComparisons(
  incidents: any[],
  timeRange: { start: Date; end: Date },
  state: any,
  logger: any
): Promise<any> {
  try {
    // Get previous period data
    const periodDuration = timeRange.end.getTime() - timeRange.start.getTime()
    const previousStart = new Date(timeRange.start.getTime() - periodDuration)
    const previousEnd = new Date(timeRange.start)
    
    const previousIncidents = await getIncidentsInTimeRange(
      { start: previousStart, end: previousEnd },
      state,
      logger
    )

    // Calculate changes
    const incidentChange = incidents.length - previousIncidents.length
    const currentAvgResolution = calculateAverageResolutionTime(incidents)
    const previousAvgResolution = calculateAverageResolutionTime(previousIncidents)
    const resolutionTimeChange = currentAvgResolution - previousAvgResolution

    const currentCostSavings = incidents.reduce((sum, i) => sum + (i.costSaved || 0) + (i.costPrevented || 0), 0)
    const previousCostSavings = previousIncidents.reduce((sum, i) => sum + (i.costSaved || 0) + (i.costPrevented || 0), 0)
    const costSavingsChange = currentCostSavings - previousCostSavings

    return {
      previousPeriod: {
        incidentChange,
        resolutionTimeChange: Math.round(resolutionTimeChange),
        costSavingsChange: Math.round(costSavingsChange * 100) / 100
      },
      baseline: {
        incidentRateVsBaseline: 0, // Would need baseline data
        resolutionTimeVsBaseline: 0, // Would need baseline data
        systemHealthVsBaseline: 0 // Would need baseline data
      }
    }
  } catch (error) {
    logger.error('Failed to calculate comparisons', {
      error: error instanceof Error ? error.message : 'Unknown error'
    })
    return {
      previousPeriod: {
        incidentChange: 0,
        resolutionTimeChange: 0,
        costSavingsChange: 0
      },
      baseline: {
        incidentRateVsBaseline: 0,
        resolutionTimeVsBaseline: 0,
        systemHealthVsBaseline: 0
      }
    }
  }
}

/**
 * Helper functions
 */
function createTimeBuckets(timeRange: { start: Date; end: Date }, groupBy: string): Date[] {
  const buckets: Date[] = []
  const current = new Date(timeRange.start)
  
  while (current < timeRange.end) {
    buckets.push(new Date(current))
    
    switch (groupBy) {
      case 'hour':
        current.setHours(current.getHours() + 1)
        break
      case 'day':
        current.setDate(current.getDate() + 1)
        break
      case 'week':
        current.setDate(current.getDate() + 7)
        break
    }
  }
  
  return buckets
}

function findBucketIndex(timestamp: Date, buckets: Date[], groupBy: string): number {
  for (let i = 0; i < buckets.length - 1; i++) {
    if (timestamp >= buckets[i] && timestamp < buckets[i + 1]) {
      return i
    }
  }
  return buckets.length - 1
}

function calculateAverageResolutionTime(incidents: any[]): number {
  const resolvedIncidents = incidents.filter(i => i.resolvedAt && i.detectedAt)
  if (resolvedIncidents.length === 0) return 0
  
  const totalTime = resolvedIncidents.reduce((sum, incident) => {
    const detected = new Date(incident.detectedAt).getTime()
    const resolved = new Date(incident.resolvedAt).getTime()
    return sum + (resolved - detected)
  }, 0)
  
  return totalTime / resolvedIncidents.length
}