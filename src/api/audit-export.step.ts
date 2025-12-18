import type { ApiRouteConfig } from 'motia'
import { z } from 'zod'
import { AuditRetrieval, AuditSearchFilters } from '../services/audit/audit-retrieval.js'

/**
 * API endpoint for exporting audit data for compliance reporting
 * Supports JSON and CSV formats with comprehensive filtering
 * Requirement 10.5: Audit data export for compliance
 */
export const config: ApiRouteConfig = {
  name: 'AuditExport',
  type: 'api',
  method: 'POST',
  path: '/audit/export',
  description: 'Export audit data for compliance reporting in JSON or CSV format',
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
    format: z.enum(['json', 'csv']).default('json')
  }),
  responseSchema: {
    200: z.object({
      data: z.string(),
      format: z.string(),
      filename: z.string(),
      exportTimestamp: z.string(),
      recordCount: z.number()
    }),
    400: z.object({ error: z.string() }),
    500: z.object({ error: z.string() })
  }
}

export const handler = async (req: any, { logger, state }: any) => {
  const { filters = {}, format = 'json' } = req.body

  logger.info('Audit export requested', {
    filters,
    format
  })

  try {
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

    const auditRetrieval = new AuditRetrieval(state, logger)
    
    // Export audit data
    const exportData = await auditRetrieval.exportAuditData(
      filters as AuditSearchFilters,
      format
    )

    // Generate filename
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
    const dateRangeStr = filters.dateRange 
      ? `_${filters.dateRange.start.split('T')[0]}_to_${filters.dateRange.end.split('T')[0]}`
      : ''
    const filename = `audit_export${dateRangeStr}_${timestamp}.${format}`

    // Count records for response
    let recordCount = 0
    if (format === 'json') {
      try {
        const parsed = JSON.parse(exportData)
        recordCount = parsed.entries?.length || 0
      } catch {
        recordCount = 0
      }
    } else {
      // CSV format - count lines minus header
      recordCount = Math.max(0, exportData.split('\n').length - 1)
    }

    logger.info('Audit export completed successfully', {
      format,
      recordCount,
      filename,
      dataSize: exportData.length
    })

    return {
      status: 200,
      body: {
        data: exportData,
        format,
        filename,
        exportTimestamp: new Date().toISOString(),
        recordCount
      }
    }

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    
    logger.error('Audit export failed', {
      error: errorMessage,
      stack: error instanceof Error ? error.stack : undefined,
      filters,
      format
    })

    return {
      status: 500,
      body: {
        error: 'Audit export failed',
        details: errorMessage
      }
    }
  }
}