import type { ApiRouteConfig } from 'motia'
import { z } from 'zod'
import { CostDisplayService } from '../services/cost/cost-display.js'

export const config: ApiRouteConfig = {
  name: 'CostDisplay',
  type: 'api',
  method: 'GET',
  path: '/cost-display',
  description: 'Retrieves formatted cost metrics for UI display with separate Cost Saved and Cost Prevented counters',
  emits: [],
  responseSchema: {
    200: z.object({
      costSaved: z.object({
        display: z.string(),
        value: z.number(),
        label: z.string(),
        trend: z.enum(['up', 'down', 'stable']),
        trendPercentage: z.number(),
        recentActivity: z.string()
      }),
      costPrevented: z.object({
        display: z.string(),
        value: z.number(),
        label: z.string(),
        trend: z.enum(['up', 'down', 'stable']),
        trendPercentage: z.number(),
        recentActivity: z.string()
      }),
      totalSavings: z.object({
        display: z.string(),
        value: z.number(),
        label: z.string(),
        breakdown: z.object({
          reactive: z.object({
            percentage: z.number(),
            display: z.string()
          }),
          proactive: z.object({
            percentage: z.number(),
            display: z.string()
          })
        })
      }),
      roi: z.object({
        display: z.string(),
        value: z.number(),
        label: z.string(),
        status: z.enum(['excellent', 'good', 'fair', 'poor'])
      }),
      efficiency: z.object({
        score: z.number(),
        display: z.string(),
        label: z.string(),
        status: z.enum(['excellent', 'good', 'fair', 'poor']),
        factors: z.array(z.string())
      }),
      lastUpdated: z.string(),
      dataFreshness: z.enum(['live', 'recent', 'stale'])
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
  logger.info('Cost display API request', {
    view: query.view,
    refresh: query.refresh
  })

  try {
    const costDisplayService = new CostDisplayService(state, logger)

    let responseData: any

    switch (query.view) {
      case 'dashboard':
        responseData = await getDashboardView(costDisplayService)
        break
        
      case 'detailed':
        responseData = await getDetailedView(costDisplayService)
        break
        
      case 'summary':
        responseData = await getSummaryView(costDisplayService)
        break
        
      default:
        responseData = await getDashboardView(costDisplayService)
    }

    logger.info('Cost display data retrieved successfully', {
      view: query.view,
      totalSavings: responseData.totalSavings.display,
      costSaved: responseData.costSaved.display,
      costPrevented: responseData.costPrevented.display,
      dataFreshness: responseData.dataFreshness
    })

    return {
      status: 200,
      body: responseData
    }

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    
    logger.error('Cost display API error', {
      error: errorMessage,
      stack: error instanceof Error ? error.stack : undefined,
      query
    })

    return {
      status: 500,
      body: {
        error: 'Failed to retrieve cost display data',
        details: errorMessage
      }
    }
  }
}

/**
 * Gets dashboard view with essential metrics
 */
async function getDashboardView(costDisplayService: CostDisplayService) {
  const summary = await costDisplayService.getDashboardSummary()
  
  return {
    costSaved: {
      display: summary.costSaved.value,
      value: parseFloat(summary.costSaved.value.replace(/[$,]/g, '')),
      label: 'Cost Saved (Reactive)',
      trend: summary.costSaved.trend as 'up' | 'down' | 'stable',
      trendPercentage: 0, // Would be calculated from trend
      recentActivity: `${summary.recentIncidents} recent incidents resolved`
    },
    costPrevented: {
      display: summary.costPrevented.value,
      value: parseFloat(summary.costPrevented.value.replace(/[$,]/g, '')),
      label: 'Cost Prevented (Proactive)',
      trend: summary.costPrevented.trend as 'up' | 'down' | 'stable',
      trendPercentage: 0, // Would be calculated from trend
      recentActivity: `${summary.recentPreventions} recent preventions`
    },
    totalSavings: {
      display: summary.totalSavings.value,
      value: parseFloat(summary.totalSavings.value.replace(/[$,]/g, '')),
      label: 'Total Savings',
      breakdown: {
        reactive: {
          percentage: 50, // Would be calculated from actual data
          display: summary.costSaved.value
        },
        proactive: {
          percentage: 50, // Would be calculated from actual data
          display: summary.costPrevented.value
        }
      }
    },
    roi: {
      display: summary.roi.value,
      value: parseFloat(summary.roi.value.replace('%', '')),
      label: 'Return on Investment',
      status: summary.roi.status as 'excellent' | 'good' | 'fair' | 'poor'
    },
    efficiency: {
      score: 85, // Would be calculated from actual metrics
      display: '85/100',
      label: 'System Efficiency',
      status: summary.systemHealth,
      factors: ['High prevention rate', 'Fast incident resolution']
    },
    lastUpdated: new Date().toISOString(),
    dataFreshness: 'live' as const
  }
}

/**
 * Gets detailed view with comprehensive metrics
 */
async function getDetailedView(costDisplayService: CostDisplayService) {
  const displayMetrics = await costDisplayService.getDisplayMetrics()
  
  return {
    costSaved: displayMetrics.costSaved,
    costPrevented: displayMetrics.costPrevented,
    totalSavings: displayMetrics.totalSavings,
    roi: displayMetrics.roi,
    efficiency: displayMetrics.efficiency,
    breakdowns: displayMetrics.breakdowns,
    trends: displayMetrics.trends,
    recentActivity: displayMetrics.recentActivity,
    lastUpdated: displayMetrics.lastUpdated,
    dataFreshness: displayMetrics.dataFreshness
  }
}

/**
 * Gets summary view with key metrics only
 */
async function getSummaryView(costDisplayService: CostDisplayService) {
  const summary = await costDisplayService.getDashboardSummary()
  
  return {
    costSaved: {
      display: summary.costSaved.value,
      value: parseFloat(summary.costSaved.value.replace(/[$,]/g, '')),
      label: 'Cost Saved',
      trend: 'stable' as const,
      trendPercentage: 0,
      recentActivity: `${summary.recentIncidents} incidents`
    },
    costPrevented: {
      display: summary.costPrevented.value,
      value: parseFloat(summary.costPrevented.value.replace(/[$,]/g, '')),
      label: 'Cost Prevented',
      trend: 'stable' as const,
      trendPercentage: 0,
      recentActivity: `${summary.recentPreventions} preventions`
    },
    totalSavings: {
      display: summary.totalSavings.value,
      value: parseFloat(summary.totalSavings.value.replace(/[$,]/g, '')),
      label: 'Total Savings',
      breakdown: {
        reactive: { percentage: 50, display: summary.costSaved.value },
        proactive: { percentage: 50, display: summary.costPrevented.value }
      }
    },
    roi: {
      display: summary.roi.value,
      value: parseFloat(summary.roi.value.replace('%', '')),
      label: 'ROI',
      status: summary.roi.status as 'excellent' | 'good' | 'fair' | 'poor'
    },
    efficiency: {
      score: 85,
      display: '85/100',
      label: 'Efficiency',
      status: summary.systemHealth,
      factors: []
    },
    lastUpdated: new Date().toISOString(),
    dataFreshness: 'live' as const
  }
}