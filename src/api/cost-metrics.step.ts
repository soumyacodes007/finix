import type { ApiRouteConfig } from 'motia'
import { z } from 'zod'
import { CostTracker } from '../services/cost/cost-tracker.js'

export const config: ApiRouteConfig = {
  name: 'CostMetrics',
  type: 'api',
  method: 'GET',
  path: '/cost-metrics',
  description: 'Retrieves comprehensive cost tracking metrics for the AI Incident Commander',
  emits: [],
  queryParams: [
    { name: 'period', description: 'Time period for metrics (current, daily, weekly, monthly)' },
    { name: 'startDate', description: 'Start date for custom period (ISO 8601)' },
    { name: 'endDate', description: 'End date for custom period (ISO 8601)' },
    { name: 'format', description: 'Response format (summary, detailed, report)' }
  ],
  responseSchema: {
    200: z.object({
      metrics: z.object({
        costSaved: z.object({
          total: z.number(),
          byIncident: z.record(z.string(), z.number()),
          byWorkflowType: z.record(z.string(), z.number()),
          byErrorType: z.record(z.string(), z.number()),
          lastUpdated: z.string()
        }),
        costPrevented: z.object({
          total: z.number(),
          byWorkflow: z.record(z.string(), z.number()),
          byWorkflowType: z.record(z.string(), z.number()),
          byBudgetType: z.record(z.string(), z.number()),
          lastUpdated: z.string()
        }),
        totalSavings: z.number(),
        savingsBreakdown: z.object({
          reactive: z.number(),
          proactive: z.number(),
          reactivePercentage: z.number(),
          proactivePercentage: z.number()
        }),
        averageCostPerIncident: z.number(),
        averagePreventionPerWorkflow: z.number(),
        roi: z.number()
      }),
      period: z.object({
        type: z.string(),
        start: z.string().optional(),
        end: z.string().optional()
      }),
      retrievedAt: z.string()
    }),
    400: z.object({
      error: z.string(),
      details: z.string().optional()
    }),
    500: z.object({
      error: z.string(),
      details: z.string().optional()
    })
  }
}

export const handler = async (req: any, { logger, state }: any) => {
  const query = req.query || {}
  logger.info('Cost metrics API request', {
    period: query.period,
    format: query.format,
    startDate: query.startDate,
    endDate: query.endDate
  })

  try {
    const costTracker = new CostTracker(state, logger)

    // Validate date parameters if provided
    let startDate: Date | undefined
    let endDate: Date | undefined

    if (query.startDate) {
      startDate = new Date(query.startDate)
      if (isNaN(startDate.getTime())) {
        return {
          status: 400,
          body: {
            error: 'Invalid startDate format',
            details: 'startDate must be a valid ISO 8601 date string'
          }
        }
      }
    }

    if (query.endDate) {
      endDate = new Date(query.endDate)
      if (isNaN(endDate.getTime())) {
        return {
          status: 400,
          body: {
            error: 'Invalid endDate format',
            details: 'endDate must be a valid ISO 8601 date string'
          }
        }
      }
    }

    // Validate date range
    if (startDate && endDate && startDate > endDate) {
      return {
        status: 400,
        body: {
          error: 'Invalid date range',
          details: 'startDate must be before endDate'
        }
      }
    }

    let responseData: any

    switch (query.format) {
      case 'summary':
        responseData = await getSummaryMetrics(costTracker, query.period)
        break
        
      case 'detailed':
        responseData = await getDetailedMetrics(costTracker, query.period, startDate, endDate)
        break
        
      case 'report':
        if (!startDate || !endDate) {
          return {
            status: 400,
            body: {
              error: 'Date range required for report format',
              details: 'Both startDate and endDate are required when format=report'
            }
          }
        }
        responseData = await getReportMetrics(costTracker, startDate, endDate)
        break
        
      default:
        responseData = await getSummaryMetrics(costTracker, query.period)
    }

    logger.info('Cost metrics retrieved successfully', {
      period: query.period,
      format: query.format,
      totalSavings: responseData.metrics.totalSavings,
      reactive: responseData.metrics.costSaved.total,
      proactive: responseData.metrics.costPrevented.total
    })

    return {
      status: 200,
      body: responseData
    }

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    
    logger.error('Cost metrics API error', {
      error: errorMessage,
      stack: error instanceof Error ? error.stack : undefined,
      query
    })

    return {
      status: 500,
      body: {
        error: 'Failed to retrieve cost metrics',
        details: errorMessage
      }
    }
  }
}

/**
 * Gets summary cost metrics
 */
async function getSummaryMetrics(costTracker: CostTracker, period: string) {
  const metrics = await costTracker.getCostMetrics()
  
  return {
    metrics,
    period: {
      type: period,
      start: period === 'current' ? undefined : new Date(Date.now() - getPeriodMs(period)).toISOString(),
      end: new Date().toISOString()
    },
    retrievedAt: new Date().toISOString()
  }
}

/**
 * Gets detailed cost metrics with additional breakdowns
 */
async function getDetailedMetrics(
  costTracker: CostTracker, 
  period: string, 
  startDate?: Date, 
  endDate?: Date
) {
  const metrics = await costTracker.getCostMetrics()
  
  // Add additional detailed information
  const detailedMetrics = {
    ...metrics,
    additionalBreakdowns: {
      topIncidentsByValue: getTopIncidentsByValue(metrics.costSaved.byIncident),
      topWorkflowTypesByPrevention: getTopWorkflowTypesByValue(metrics.costPrevented.byWorkflowType),
      efficiencyMetrics: {
        preventionToResolutionRatio: metrics.costPrevented.total > 0 ? 
          metrics.costSaved.total / metrics.costPrevented.total : 0,
        avgSavingsPerDay: calculateAvgSavingsPerDay(metrics.totalSavings),
        systemEfficiencyScore: calculateSystemEfficiencyScore(metrics)
      }
    }
  }
  
  return {
    metrics: detailedMetrics,
    period: {
      type: period,
      start: startDate?.toISOString() || (period === 'current' ? undefined : new Date(Date.now() - getPeriodMs(period)).toISOString()),
      end: endDate?.toISOString() || new Date().toISOString()
    },
    retrievedAt: new Date().toISOString()
  }
}

/**
 * Gets comprehensive report metrics
 */
async function getReportMetrics(costTracker: CostTracker, startDate: Date, endDate: Date) {
  const metrics = await costTracker.getCostMetrics()
  const report = await costTracker.getCostSavingsReport(startDate, endDate)
  
  return {
    metrics,
    report,
    period: {
      type: 'custom',
      start: startDate.toISOString(),
      end: endDate.toISOString()
    },
    retrievedAt: new Date().toISOString()
  }
}

/**
 * Helper functions
 */

function getPeriodMs(period: string): number {
  const periods = {
    daily: 24 * 60 * 60 * 1000,
    weekly: 7 * 24 * 60 * 60 * 1000,
    monthly: 30 * 24 * 60 * 60 * 1000
  }
  
  return periods[period as keyof typeof periods] || 0
}

function getTopIncidentsByValue(byIncident: Record<string, number>): Array<{ incidentId: string; value: number }> {
  return Object.entries(byIncident)
    .map(([incidentId, value]) => ({ incidentId, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 10) // Top 10
}

function getTopWorkflowTypesByValue(byWorkflowType: Record<string, number>): Array<{ workflowType: string; value: number }> {
  return Object.entries(byWorkflowType)
    .map(([workflowType, value]) => ({ workflowType, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 10) // Top 10
}

function calculateAvgSavingsPerDay(totalSavings: number): number {
  // Simplified calculation - in reality would use actual time period
  const daysActive = 30 // Assume 30 days for now
  return totalSavings / daysActive
}

function calculateSystemEfficiencyScore(metrics: any): number {
  // Composite efficiency score based on multiple factors
  let score = 0
  
  // ROI component (0-40 points)
  score += Math.min(40, metrics.roi * 0.4)
  
  // Proactive vs reactive balance (0-30 points)
  const balanceScore = 30 - Math.abs(metrics.savingsBreakdown.reactivePercentage - 50) * 0.6
  score += Math.max(0, balanceScore)
  
  // Total savings magnitude (0-30 points)
  const savingsScore = Math.min(30, Math.log10(metrics.totalSavings + 1) * 10)
  score += savingsScore
  
  return Math.min(100, Math.max(0, score))
}