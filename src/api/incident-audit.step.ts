import type { ApiRouteConfig } from 'motia'
import { z } from 'zod'
import { AuditRetrieval } from '../services/audit/audit-retrieval.js'

/**
 * API endpoint for retrieving complete audit history for a specific incident
 * Provides comprehensive incident timeline and metrics
 * Requirement 10.5: Comprehensive incident history
 */
export const config: ApiRouteConfig = {
  name: 'IncidentAudit',
  type: 'api',
  method: 'GET',
  path: '/audit/incidents/:incidentId',
  description: 'Get complete audit history and timeline for a specific incident',
  emits: [],
  responseSchema: {
    200: z.object({
      incidentId: z.string(),
      signature: z.string().optional(),
      timeline: z.array(z.object({
        phase: z.string(),
        action: z.string(),
        timestamp: z.string(),
        outcome: z.string(),
        duration: z.number().optional()
      })),
      totalDuration: z.number(),
      resolutionMethod: z.enum(['antibody', 'strategy', 'manual', 'escalated']),
      costImpact: z.object({
        saved: z.number(),
        prevented: z.number(),
        incurred: z.number()
      }),
      strategiesGenerated: z.number(),
      sandboxesRun: z.number(),
      antibodiesInvolved: z.array(z.string()),
      auditEntryCount: z.number()
    }),
    404: z.object({ error: z.string() }),
    500: z.object({ error: z.string() })
  }
}

export const handler = async (req: any, { logger, state }: any) => {
  const { incidentId } = req.pathParams || req.params || {}

  logger.info('Incident audit history requested', { incidentId })

  try {
    const auditRetrieval = new AuditRetrieval(state, logger)
    
    // Get incident audit summary
    const auditSummary = await auditRetrieval.getIncidentAuditHistory(incidentId)

    logger.info('Incident audit history retrieved successfully', {
      incidentId,
      entryCount: auditSummary.auditEntryCount,
      resolutionMethod: auditSummary.resolutionMethod,
      totalDuration: auditSummary.totalDuration
    })

    return {
      status: 200,
      body: auditSummary
    }

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    
    logger.error('Failed to retrieve incident audit history', {
      incidentId,
      error: errorMessage,
      stack: error instanceof Error ? error.stack : undefined
    })

    // Check if it's a "not found" error
    if (errorMessage.includes('No audit entries found')) {
      return {
        status: 404,
        body: {
          error: `No audit history found for incident: ${incidentId}`
        }
      }
    }

    return {
      status: 500,
      body: {
        error: 'Failed to retrieve incident audit history',
        details: errorMessage
      }
    }
  }
}