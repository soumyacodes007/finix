import type { ApiRouteConfig } from 'motia'
import { z } from 'zod'

/**
 * API endpoint for incident statistics and metrics
 * Provides comprehensive incident analytics and system performance metrics
 * Requirements: 2.1, 10.5
 */
export const config: ApiRouteConfig = {
  name: 'IncidentMetrics',
  type: 'api',
  method: 'GET',
  path: '/incidents/metrics',
  description: 'Get comprehensive incident statistics and system performance metrics',
  emits: [],
  queryParams: [
    { name: 'timeframe', description: 'Time frame for metrics (1h, 24h, 7d, 30d, 90d)' },
    { name: 'groupBy', description: 'Group results by (hour, day, week, month)' },
    { name: 'includeBreakdown', description: 'Include detailed breakdown by error type and workflow' }
  ],
  responseSchema: {
    200: z.object({
      timeframe: z.string(),
      generatedAt: z.string(),
      summary: z.object({
        totalIncidents: z.number(),
        activeIncidents: z.number(),
        resolvedIncidents: z.number(),
        escalatedIncidents: z.number(),
        avgResolutionTime: z.number(),
        medianResolutionTime: z.number(),
        totalCostSaved: z.number(),
        totalCostPrevented: z.number(),
        systemAvailability: z.number(),
        mttr: z.number(), // Mean Time To Recovery
        mtbf: z.number()  // Mean Time Between Failures
      }),
      breakdown: z.object({
        byErrorType: z.record(z.string(), z.object({
          count: z.number(),
          avgResolutionTime: z.number(),
          costImpact: z.number(),
          resolutionMethods: z.record(z.string(), z.number())
        })),
        byWorkflowType: z.record(z.string(), z.object({
          count: z.number(),
          avgResolutionTime: z.number(),
          costImpact: z.number(),
          successRate: z.number()
        })),
        byResolutionMethod: z.record(z.string(), z.object({
          count: z.number(),
          avgResolutionTime: z.number(),
          successRate: z.number(),
          costEffectiveness: z.number()
        }))
      }),
      trends: z.array(z.object({
        timestamp: z.string(),
        incidentCount: z.number(),
        resolutionTime: z.number(),
        costSaved: z.number(),
        systemLoad: z.number()
      })).optional(),
      immuneSystemMetrics: z.object({
        antibodyCount: z.number(),
        antibodySuccessRate: z.number(),
        avgAntibodyRecoveryTime: z.number(),
        strategyGenerationSuccessRate: z.number(),
        sandboxTestSuccessRate: z.number(),
        immuneSystemEffectiveness: z.number()
      }),
      comparison: z.object({
        previousPeriod: z.object({
          totalIncidents: z.number(),
          avgResolutionTime: z.number(),
          totalCostSaved: z.number()
        }),
        changePercent: z.object({
          incidents: z.number(),
          resolutionTime: z.number(),
          costSaved: z.number()
        })
      }).optional(),
      projections: z.object({
        nextPeriod: z.object({
          expectedIncidents: z.number(),
          expectedCostSaved: z.number(),
          confidenceInterval: z.object({
            lower: z.number(),
            upper: z.number()
          })
        })
      }).optional()
    }),
    400: z.object({ error: z.string() }),
    500: z.object({ error: z.string() })
  }
}

export const handler = async (req: any, { logger, state }: any) => {
  const { timeframe, groupBy, workflowType, tenantId, includeComparison, includeProjections } = req.query || {}

  logger.info('Incident metrics requested', {
    timeframe,
    groupBy,
    workflowType,
    tenantId,
    includeComparison,
    includeProjections
  })

  try {
    // Calculate time range
    const timeRange = calculateTimeRange(timeframe)
    
    // Get incidents within timeframe
    const incidents = await getIncidentsInTimeRange(timeRange, { workflowType, tenantId }, state, logger)
    
    // Calculate summary metrics
    const summary = calculateSummaryMetrics(incidents, timeRange)
    
    // Calculate breakdown metrics
    const breakdown = calculateBreakdownMetrics(incidents)
    
    // Calculate trends if groupBy is specified
    let trends = undefined
    if (groupBy) {
      trends = calculateTrendMetrics(incidents, timeRange, groupBy)
    }
    
    // Calculate immune system metrics
    const immuneSystemMetrics = await calculateImmuneSystemMetrics(state, logger)
    
    // Calculate comparison if requested
    let comparison = undefined
    if (includeComparison) {
      comparison = await calculateComparisonMetrics(timeRange, { workflowType, tenantId }, state, logger)
    }
    
    // Calculate projections if requested
    let projections = undefined
    if (includeProjections) {
      projections = calculateProjections(incidents, timeRange)
    }

    const response = {
      timeframe,
      generatedAt: new Date().toISOString(),
      summary,
      breakdown,
      trends,
      immuneSystemMetrics,
      comparison,
      projections
    }

    logger.info('Incident metrics calculated successfully', {
      timeframe,
      totalIncidents: incidents.length,
      summaryGenerated: true,
      trendsGenerated: !!trends,
      comparisonGenerated: !!comparison,
      projectionsGenerated: !!projections
    })

    return {
      status: 200,
      body: response
    }

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    
    logger.error('Failed to calculate incident metrics', {
      error: errorMessage,
      stack: error instanceof Error ? error.stack : undefined,
      query
    })

    return {
      status: 500,
      body: {
        error: 'Failed to calculate incident metrics',
        details: errorMessage
      }
    }
  }
}

/**
 * Calculate time range based on timeframe parameter
 */
function calculateTimeRange(timeframe: string): { start: Date; end: Date } {
  const end = new Date()
  const start = new Date()

  switch (timeframe) {
    case '1h':
      start.setHours(start.getHours() - 1)
      break
    case '24h':
      start.setHours(start.getHours() - 24)
      break
    case '7d':
      start.setDate(start.getDate() - 7)
      break
    case '30d':
      start.setDate(start.getDate() - 30)
      break
    case '90d':
      start.setDate(start.getDate() - 90)
      break
    default:
      start.setHours(start.getHours() - 24)
  }

  return { start, end }
}

/**
 * Get incidents within specified time range with filters
 */
async function getIncidentsInTimeRange(
  timeRange: { start: Date; end: Date },
  filters: { workflowType?: string[]; tenantId?: string },
  state: any,
  logger: any
): Promise<any[]> {
  try {
    const allIncidents = await state.getGroup('incidents') || {}
    const incidents = Object.values(allIncidents) as any[]

    return incidents.filter(incident => {
      // Time range filter
      const detectedAt = new Date(incident.detectedAt)
      if (detectedAt < timeRange.start || detectedAt > timeRange.end) {
        return false
      }

      // Workflow type filter
      if (filters.workflowType && !filters.workflowType.includes(incident.affectedWorkflowType)) {
        return false
      }

      // Tenant ID filter (would need to be implemented based on workflow-tenant mapping)
      if (filters.tenantId) {
        // Skip for now - would require workflow lookup
      }

      return true
    })
  } catch (error) {
    logger.error('Failed to get incidents in time range', {
      error: error instanceof Error ? error.message : 'Unknown error'
    })
    return []
  }
}

/**
 * Calculate summary metrics
 */
function calculateSummaryMetrics(incidents: any[], timeRange: { start: Date; end: Date }): any {
  const totalIncidents = incidents.length
  const activeIncidents = incidents.filter(i => ['DETECTED', 'RACING'].includes(i.status)).length
  const resolvedIncidents = incidents.filter(i => i.status === 'RESOLVED').length
  const escalatedIncidents = incidents.filter(i => i.status === 'ESCALATED').length

  // Calculate resolution times
  const resolvedWithTime = incidents.filter(i => i.resolvedAt && i.detectedAt)
  const resolutionTimes = resolvedWithTime.map(i => {
    return new Date(i.resolvedAt).getTime() - new Date(i.detectedAt).getTime()
  })

  const avgResolutionTime = resolutionTimes.length > 0 
    ? resolutionTimes.reduce((sum, time) => sum + time, 0) / resolutionTimes.length 
    : 0

  const medianResolutionTime = resolutionTimes.length > 0
    ? calculateMedian(resolutionTimes)
    : 0

  // Calculate costs
  const totalCostSaved = incidents.reduce((sum, i) => sum + (i.costSaved || 0), 0)
  const totalCostPrevented = incidents.reduce((sum, i) => sum + (i.costPrevented || 0), 0)

  // Calculate system availability (simplified)
  const timeRangeMs = timeRange.end.getTime() - timeRange.start.getTime()
  const totalDowntimeMs = resolutionTimes.reduce((sum, time) => sum + time, 0)
  const systemAvailability = timeRangeMs > 0 ? ((timeRangeMs - totalDowntimeMs) / timeRangeMs) * 100 : 100

  // Calculate MTTR (Mean Time To Recovery)
  const mttr = avgResolutionTime

  // Calculate MTBF (Mean Time Between Failures)
  const mtbf = totalIncidents > 1 ? timeRangeMs / (totalIncidents - 1) : timeRangeMs

  return {
    totalIncidents,
    activeIncidents,
    resolvedIncidents,
    escalatedIncidents,
    avgResolutionTime: Math.round(avgResolutionTime),
    medianResolutionTime: Math.round(medianResolutionTime),
    totalCostSaved: Math.round(totalCostSaved * 100) / 100,
    totalCostPrevented: Math.round(totalCostPrevented * 100) / 100,
    systemAvailability: Math.round(systemAvailability * 100) / 100,
    mttr: Math.round(mttr),
    mtbf: Math.round(mtbf)
  }
}

/**
 * Calculate breakdown metrics by various dimensions
 */
function calculateBreakdownMetrics(incidents: any[]): any {
  // By error type
  const byErrorType: Record<string, any> = {}
  const byWorkflowType: Record<string, any> = {}
  const byResolutionMethod: Record<string, any> = {}

  incidents.forEach(incident => {
    // Error type breakdown
    if (!byErrorType[incident.errorType]) {
      byErrorType[incident.errorType] = {
        count: 0,
        totalResolutionTime: 0,
        totalCostImpact: 0,
        resolutionMethods: {}
      }
    }
    byErrorType[incident.errorType].count++
    if (incident.resolvedAt && incident.detectedAt) {
      const resolutionTime = new Date(incident.resolvedAt).getTime() - new Date(incident.detectedAt).getTime()
      byErrorType[incident.errorType].totalResolutionTime += resolutionTime
    }
    byErrorType[incident.errorType].totalCostImpact += (incident.costSaved || 0) + (incident.costPrevented || 0)
    
    if (incident.resolutionMethod) {
      byErrorType[incident.errorType].resolutionMethods[incident.resolutionMethod] = 
        (byErrorType[incident.errorType].resolutionMethods[incident.resolutionMethod] || 0) + 1
    }

    // Workflow type breakdown
    if (!byWorkflowType[incident.affectedWorkflowType]) {
      byWorkflowType[incident.affectedWorkflowType] = {
        count: 0,
        totalResolutionTime: 0,
        totalCostImpact: 0,
        resolved: 0
      }
    }
    byWorkflowType[incident.affectedWorkflowType].count++
    if (incident.resolvedAt && incident.detectedAt) {
      const resolutionTime = new Date(incident.resolvedAt).getTime() - new Date(incident.detectedAt).getTime()
      byWorkflowType[incident.affectedWorkflowType].totalResolutionTime += resolutionTime
    }
    byWorkflowType[incident.affectedWorkflowType].totalCostImpact += (incident.costSaved || 0) + (incident.costPrevented || 0)
    if (incident.status === 'RESOLVED') {
      byWorkflowType[incident.affectedWorkflowType].resolved++
    }

    // Resolution method breakdown
    if (incident.resolutionMethod) {
      if (!byResolutionMethod[incident.resolutionMethod]) {
        byResolutionMethod[incident.resolutionMethod] = {
          count: 0,
          totalResolutionTime: 0,
          totalCostImpact: 0,
          successful: 0
        }
      }
      byResolutionMethod[incident.resolutionMethod].count++
      if (incident.resolvedAt && incident.detectedAt) {
        const resolutionTime = new Date(incident.resolvedAt).getTime() - new Date(incident.detectedAt).getTime()
        byResolutionMethod[incident.resolutionMethod].totalResolutionTime += resolutionTime
      }
      byResolutionMethod[incident.resolutionMethod].totalCostImpact += (incident.costSaved || 0) + (incident.costPrevented || 0)
      if (incident.status === 'RESOLVED') {
        byResolutionMethod[incident.resolutionMethod].successful++
      }
    }
  })

  // Calculate averages and rates
  Object.keys(byErrorType).forEach(errorType => {
    const data = byErrorType[errorType]
    data.avgResolutionTime = data.count > 0 ? data.totalResolutionTime / data.count : 0
    data.costImpact = data.totalCostImpact
    delete data.totalResolutionTime
    delete data.totalCostImpact
  })

  Object.keys(byWorkflowType).forEach(workflowType => {
    const data = byWorkflowType[workflowType]
    data.avgResolutionTime = data.count > 0 ? data.totalResolutionTime / data.count : 0
    data.costImpact = data.totalCostImpact
    data.successRate = data.count > 0 ? (data.resolved / data.count) * 100 : 0
    delete data.totalResolutionTime
    delete data.totalCostImpact
    delete data.resolved
  })

  Object.keys(byResolutionMethod).forEach(method => {
    const data = byResolutionMethod[method]
    data.avgResolutionTime = data.count > 0 ? data.totalResolutionTime / data.count : 0
    data.successRate = data.count > 0 ? (data.successful / data.count) * 100 : 0
    data.costEffectiveness = data.avgResolutionTime > 0 ? data.totalCostImpact / data.avgResolutionTime : 0
    delete data.totalResolutionTime
    delete data.totalCostImpact
    delete data.successful
  })

  return {
    byErrorType,
    byWorkflowType,
    byResolutionMethod
  }
}

/**
 * Calculate trend metrics over time
 */
function calculateTrendMetrics(
  incidents: any[],
  timeRange: { start: Date; end: Date },
  groupBy: string
): any[] {
  const trends: any[] = []
  const timeRangeMs = timeRange.end.getTime() - timeRange.start.getTime()
  
  // Determine interval based on groupBy
  let intervalMs: number
  switch (groupBy) {
    case 'hour':
      intervalMs = 60 * 60 * 1000
      break
    case 'day':
      intervalMs = 24 * 60 * 60 * 1000
      break
    case 'week':
      intervalMs = 7 * 24 * 60 * 60 * 1000
      break
    case 'month':
      intervalMs = 30 * 24 * 60 * 60 * 1000
      break
    default:
      intervalMs = 60 * 60 * 1000
  }

  // Create time buckets
  const bucketCount = Math.ceil(timeRangeMs / intervalMs)
  for (let i = 0; i < bucketCount; i++) {
    const bucketStart = new Date(timeRange.start.getTime() + (i * intervalMs))
    const bucketEnd = new Date(Math.min(bucketStart.getTime() + intervalMs, timeRange.end.getTime()))
    
    const bucketIncidents = incidents.filter(incident => {
      const detectedAt = new Date(incident.detectedAt)
      return detectedAt >= bucketStart && detectedAt < bucketEnd
    })

    const avgResolutionTime = bucketIncidents.length > 0
      ? bucketIncidents
          .filter(i => i.resolvedAt && i.detectedAt)
          .reduce((sum, i) => {
            return sum + (new Date(i.resolvedAt).getTime() - new Date(i.detectedAt).getTime())
          }, 0) / bucketIncidents.length
      : 0

    const costSaved = bucketIncidents.reduce((sum, i) => sum + (i.costSaved || 0), 0)
    
    // Simulate system load (would be real metrics in production)
    const systemLoad = Math.random() * 100

    trends.push({
      timestamp: bucketStart.toISOString(),
      incidentCount: bucketIncidents.length,
      resolutionTime: Math.round(avgResolutionTime),
      costSaved: Math.round(costSaved * 100) / 100,
      systemLoad: Math.round(systemLoad * 100) / 100
    })
  }

  return trends
}

/**
 * Calculate immune system performance metrics
 */
async function calculateImmuneSystemMetrics(state: any, logger: any): Promise<any> {
  try {
    // Get antibodies
    const antibodies = await state.getGroup('antibodies') || {}
    const antibodyList = Object.values(antibodies) as any[]

    const antibodyCount = antibodyList.length
    const antibodySuccessRate = antibodyList.length > 0
      ? antibodyList.reduce((sum, a) => sum + (a.successRate || 0), 0) / antibodyList.length
      : 0

    const avgAntibodyRecoveryTime = antibodyList.length > 0
      ? antibodyList.reduce((sum, a) => sum + (a.avgRecoveryTimeMs || 0), 0) / antibodyList.length
      : 0

    // Get strategy generation results (would be tracked in real system)
    const strategyGenerationSuccessRate = 85 // Simulated - would be calculated from actual data

    // Get sandbox test results (would be tracked in real system)
    const sandboxTestSuccessRate = 78 // Simulated - would be calculated from actual data

    // Calculate overall immune system effectiveness
    const immuneSystemEffectiveness = (
      (antibodySuccessRate * 0.4) +
      (strategyGenerationSuccessRate * 0.3) +
      (sandboxTestSuccessRate * 0.3)
    )

    return {
      antibodyCount,
      antibodySuccessRate: Math.round(antibodySuccessRate * 100) / 100,
      avgAntibodyRecoveryTime: Math.round(avgAntibodyRecoveryTime),
      strategyGenerationSuccessRate: Math.round(strategyGenerationSuccessRate * 100) / 100,
      sandboxTestSuccessRate: Math.round(sandboxTestSuccessRate * 100) / 100,
      immuneSystemEffectiveness: Math.round(immuneSystemEffectiveness * 100) / 100
    }
  } catch (error) {
    logger.error('Failed to calculate immune system metrics', {
      error: error instanceof Error ? error.message : 'Unknown error'
    })
    return {
      antibodyCount: 0,
      antibodySuccessRate: 0,
      avgAntibodyRecoveryTime: 0,
      strategyGenerationSuccessRate: 0,
      sandboxTestSuccessRate: 0,
      immuneSystemEffectiveness: 0
    }
  }
}

/**
 * Calculate comparison metrics with previous period
 */
async function calculateComparisonMetrics(
  currentTimeRange: { start: Date; end: Date },
  filters: any,
  state: any,
  logger: any
): Promise<any> {
  try {
    const timeRangeMs = currentTimeRange.end.getTime() - currentTimeRange.start.getTime()
    const previousTimeRange = {
      start: new Date(currentTimeRange.start.getTime() - timeRangeMs),
      end: currentTimeRange.start
    }

    const previousIncidents = await getIncidentsInTimeRange(previousTimeRange, filters, state, logger)
    const previousSummary = calculateSummaryMetrics(previousIncidents, previousTimeRange)

    // Get current period summary for comparison
    const currentIncidents = await getIncidentsInTimeRange(currentTimeRange, filters, state, logger)
    const currentSummary = calculateSummaryMetrics(currentIncidents, currentTimeRange)

    const calculateChangePercent = (current: number, previous: number): number => {
      if (previous === 0) return current > 0 ? 100 : 0
      return ((current - previous) / previous) * 100
    }

    return {
      previousPeriod: {
        totalIncidents: previousSummary.totalIncidents,
        avgResolutionTime: previousSummary.avgResolutionTime,
        totalCostSaved: previousSummary.totalCostSaved
      },
      changePercent: {
        incidents: Math.round(calculateChangePercent(currentSummary.totalIncidents, previousSummary.totalIncidents) * 100) / 100,
        resolutionTime: Math.round(calculateChangePercent(currentSummary.avgResolutionTime, previousSummary.avgResolutionTime) * 100) / 100,
        costSaved: Math.round(calculateChangePercent(currentSummary.totalCostSaved, previousSummary.totalCostSaved) * 100) / 100
      }
    }
  } catch (error) {
    logger.error('Failed to calculate comparison metrics', {
      error: error instanceof Error ? error.message : 'Unknown error'
    })
    return null
  }
}

/**
 * Calculate projections for next period
 */
function calculateProjections(incidents: any[], timeRange: { start: Date; end: Date }): any {
  // Simple linear projection based on current trends
  const incidentCount = incidents.length
  const timeRangeMs = timeRange.end.getTime() - timeRange.start.getTime()
  const incidentRate = incidentCount / timeRangeMs

  // Project for next period of same duration
  const expectedIncidents = Math.round(incidentRate * timeRangeMs)
  
  const avgCostSaved = incidents.length > 0
    ? incidents.reduce((sum, i) => sum + (i.costSaved || 0), 0) / incidents.length
    : 0
  
  const expectedCostSaved = expectedIncidents * avgCostSaved

  // Simple confidence interval (±20%)
  const confidenceInterval = {
    lower: Math.round(expectedIncidents * 0.8),
    upper: Math.round(expectedIncidents * 1.2)
  }

  return {
    nextPeriod: {
      expectedIncidents,
      expectedCostSaved: Math.round(expectedCostSaved * 100) / 100,
      confidenceInterval
    }
  }
}

/**
 * Calculate median of an array of numbers
 */
function calculateMedian(numbers: number[]): number {
  const sorted = [...numbers].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  
  if (sorted.length % 2 === 0) {
    return (sorted[middle - 1] + sorted[middle]) / 2
  } else {
    return sorted[middle]
  }
}