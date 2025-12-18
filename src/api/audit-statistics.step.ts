import type { ApiRouteConfig } from 'motia'
import { z } from 'zod'
import { AuditRetrieval } from '../services/audit/audit-retrieval.js'

/**
 * API endpoint for audit statistics and system analysis
 * Provides comprehensive system metrics and performance analysis
 * Requirement 10.5: System analysis and reporting
 */
export const config: ApiRouteConfig = {
  name: 'AuditStatistics',
  type: 'api',
  method: 'GET',
  path: '/audit/statistics',
  description: 'Get comprehensive audit statistics and system analysis',
  emits: [],
  queryParams: [
    { name: 'startDate', description: 'Start date for statistics (ISO 8601)' },
    { name: 'endDate', description: 'End date for statistics (ISO 8601)' }
  ],

  responseSchema: {
    200: z.object({
      totalIncidents: z.number(),
      resolutionMethods: z.record(z.string(), z.number()),
      avgResolutionTime: z.number(),
      totalCostSaved: z.number(),
      totalCostPrevented: z.number(),
      phaseDistribution: z.record(z.string(), z.number()),
      outcomeDistribution: z.record(z.string(), z.number()),
      componentActivity: z.record(z.string(), z.number()),
      antibodyEffectiveness: z.object({
        totalApplications: z.number(),
        successRate: z.number(),
        avgRecoveryTime: z.number()
      }),
      dateRange: z.object({
        start: z.string().optional(),
        end: z.string().optional()
      }).optional()
    }),
    400: z.object({ error: z.string() }),
    500: z.object({ error: z.string() })
  }
}

export const handler = async (req: any, { logger, state }: any) => {
  const { startDate, endDate } = req.query || {}

  logger.info('Audit statistics requested', { startDate, endDate })

  try {
    // Validate date range if provided
    let dateRange: { start: string; end: string } | undefined
    
    if (startDate || endDate) {
      if (!startDate || !endDate) {
        return {
          status: 400,
          body: {
            error: 'Both startDate and endDate must be provided when filtering by date range'
          }
        }
      }

      const start = new Date(startDate)
      const end = new Date(endDate)
      
      if (isNaN(start.getTime()) || isNaN(end.getTime())) {
        return {
          status: 400,
          body: {
            error: 'Invalid date format. Use ISO 8601 format (YYYY-MM-DDTHH:mm:ss.sssZ)'
          }
        }
      }
      
      if (start >= end) {
        return {
          status: 400,
          body: {
            error: 'Start date must be before end date'
          }
        }
      }

      dateRange = { start: startDate, end: endDate }
    }

    const auditRetrieval = new AuditRetrieval(state, logger)
    
    // Get audit statistics
    const statistics = await auditRetrieval.getAuditStatistics(dateRange)

    logger.info('Audit statistics calculated successfully', {
      totalIncidents: statistics.totalIncidents,
      avgResolutionTime: statistics.avgResolutionTime,
      totalCostSaved: statistics.totalCostSaved,
      dateRange
    })

    return {
      status: 200,
      body: {
        ...statistics,
        dateRange
      }
    }

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    
    logger.error('Failed to calculate audit statistics', {
      error: errorMessage,
      stack: error instanceof Error ? error.stack : undefined,
      startDate,
      endDate
    })

    return {
      status: 500,
      body: {
        error: 'Failed to calculate audit statistics',
        details: errorMessage
      }
    }
  }
}