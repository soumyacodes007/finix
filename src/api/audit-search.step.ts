import type { ApiRouteConfig } from 'motia'
import { z } from 'zod'
import { AuditRetrieval, AuditSearchFilters } from '../services/audit/audit-retrieval.js'

/**
 * API endpoint for searching audit entries
 * Provides comprehensive incident history with searchable and filterable records
 * Requirement 10.5: Searchable and filterable audit records
 */
export const config: ApiRouteConfig = {
  name: 'AuditSearch',
  type: 'api',
  method: 'POST',
  path: '/audit/search',
  description: 'Search audit entries with comprehensive filtering and pagination',
  emits: [],
  bodySchema: z.object({
    filters: z.object({
      incidentId: z.string().optional(),
      phase: z.array(z.string()).optional(),
      action: z.array(z.string()).optional(),
      outcome: z.array(z.string()).optional(),
      systemComponent: z.array(z.string()).optional(),
      dateRange: z.object({
        start: z.string(),
        end: z.string()
      }).optional(),
      costImpact: z.object({
        minSaved: z.number().optional(),
        maxSaved: z.number().optional(),
        minPrevented: z.number().optional(),
        maxPrevented: z.number().optional()
      }).optional(),
      duration: z.object({
        min: z.number().optional(),
        max: z.number().optional()
      }).optional(),
      textSearch: z.string().optional()
    }).optional(),
    pagination: z.object({
      offset: z.number().min(0).default(0),
      limit: z.number().min(1).max(1000).default(100)
    }).optional()
  }),
  responseSchema: {
    200: z.object({
      entries: z.array(z.any()),
      totalCount: z.number(),
      filteredCount: z.number(),
      aggregations: z.object({
        byPhase: z.record(z.string(), z.number()),
        byOutcome: z.record(z.string(), z.number()),
        byComponent: z.record(z.string(), z.number()),
        totalCostSaved: z.number(),
        totalCostPrevented: z.number(),
        avgDuration: z.number()
      })
    }),
    400: z.object({ error: z.string() }),
    500: z.object({ error: z.string() })
  }
}

export const handler = async (req: any, { logger, state }: any) => {
  const { filters = {}, pagination = { offset: 0, limit: 100 } } = req.body

  logger.info('Audit search requested', {
    filters,
    pagination
  })

  try {
    const auditRetrieval = new AuditRetrieval(state, logger)
    
    // Validate date range if provided
    if (filters.dateRange) {
      const startDate = new Date(filters.dateRange.start)
      const endDate = new Date(filters.dateRange.end)
      
      if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
        return {
          status: 400,
          body: {
            error: 'Invalid date format in dateRange. Use ISO 8601 format (YYYY-MM-DDTHH:mm:ss.sssZ)'
          }
        }
      }
      
      if (startDate >= endDate) {
        return {
          status: 400,
          body: {
            error: 'Start date must be before end date in dateRange'
          }
        }
      }
    }

    // Perform search
    const searchResult = await auditRetrieval.searchAuditEntries(
      filters as AuditSearchFilters,
      pagination
    )

    logger.info('Audit search completed successfully', {
      totalCount: searchResult.totalCount,
      filteredCount: searchResult.filteredCount,
      returnedCount: searchResult.entries.length
    })

    return {
      status: 200,
      body: searchResult
    }

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    
    logger.error('Audit search failed', {
      error: errorMessage,
      stack: error instanceof Error ? error.stack : undefined,
      filters,
      pagination
    })

    return {
      status: 500,
      body: {
        error: 'Audit search failed',
        details: errorMessage
      }
    }
  }
}