import type { ApiRouteConfig } from 'motia'
import { z } from 'zod'

/**
 * API endpoint for retrieving incident history and current incidents
 * Provides comprehensive incident management and monitoring capabilities
 * Requirements: 2.1, 10.5
 */
export const config: ApiRouteConfig = {
  name: 'GetIncidents',
  type: 'api',
  method: 'GET',
  path: '/incidents',
  description: 'Retrieve incident history with filtering, pagination, and statistics',
  flows: ['incident-management'],
  emits: [],

  responseSchema: {
    200: z.object({
      incidents: z.array(z.object({
        incidentId: z.string(),
        signature: z.string(),
        errorType: z.enum(['RATE_LIMIT_ERROR', 'TIMEOUT_ERROR', 'BUDGET_EXCEEDED']),
        affectedWorkflowType: z.string(),
        affectedWorkflowIds: z.array(z.string()),
        status: z.enum(['DETECTED', 'RACING', 'RESOLVED', 'ESCALATED']),
        detectedAt: z.string(),
        resolvedAt: z.string().optional(),
        resolutionMethod: z.enum(['antibody', 'race_winner', 'manual', 'budget_increase']).optional(),
        costSaved: z.number(),
        costPrevented: z.number(),
        strategiesTested: z.number(),
        winningStrategyId: z.string().optional(),
        appliedAntibodyId: z.string().optional(),
        resolutionDurationMs: z.number().optional(),
        escalationReason: z.string().optional()
      })),
      pagination: z.object({
        total: z.number(),
        offset: z.number(),
        limit: z.number(),
        hasMore: z.boolean()
      }),
      statistics: z.object({
        totalIncidents: z.number(),
        activeIncidents: z.number(),
        resolvedIncidents: z.number(),
        escalatedIncidents: z.number(),
        avgResolutionTime: z.number(),
        totalCostSaved: z.number(),
        totalCostPrevented: z.number(),
        resolutionMethodBreakdown: z.record(z.string(), z.number()),
        errorTypeBreakdown: z.record(z.string(), z.number())
      }).optional()
    }),
    400: z.object({ error: z.string() }),
    500: z.object({ error: z.string() })
  }
}

export const handler = async (req: any, { logger, state }: any) => {
  // Parse and validate query parameters manually since querySchema isn't supported
  const query = req.query || {}
  const validatedQuery = {
    status: query.status ? (Array.isArray(query.status) ? query.status : [query.status]) : undefined,
    errorType: query.errorType ? (Array.isArray(query.errorType) ? query.errorType : [query.errorType]) : undefined,
    workflowType: query.workflowType ? (Array.isArray(query.workflowType) ? query.workflowType : [query.workflowType]) : undefined,
    tenantId: query.tenantId,
    resolutionMethod: query.resolutionMethod ? (Array.isArray(query.resolutionMethod) ? query.resolutionMethod : [query.resolutionMethod]) : undefined,
    dateRange: query.dateRange ? (typeof query.dateRange === 'string' ? JSON.parse(query.dateRange) : query.dateRange) : undefined,
    costImpact: query.costImpact ? (typeof query.costImpact === 'string' ? JSON.parse(query.costImpact) : query.costImpact) : undefined,
    includeResolved: query.includeResolved !== undefined ? query.includeResolved === 'true' : true,
    includeStatistics: query.includeStatistics !== undefined ? query.includeStatistics === 'true' : true,
    sortBy: query.sortBy || 'detectedAt',
    sortOrder: query.sortOrder || 'desc',
    offset: query.offset ? parseInt(query.offset) : 0,
    limit: query.limit ? parseInt(query.limit) : 100
  }
  const {
    status, errorType, workflowType, tenantId, resolutionMethod,
    dateRange, costImpact, includeResolved, includeStatistics,
    sortBy, sortOrder, offset, limit
  } = validatedQuery

  logger.info('Incidents retrieval requested', {
    filters: { status, errorType, workflowType, tenantId, resolutionMethod },
    pagination: { offset, limit },
    sortBy,
    sortOrder
  })

  try {
    // Validate date range if provided
    if (dateRange) {
      const startDate = new Date(dateRange.start)
      const endDate = new Date(dateRange.end)
      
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

    // Get all incidents
    const allIncidents = await getAllIncidents(state, logger)
    
    // Apply filters
    const filteredIncidents = applyIncidentFilters(allIncidents, {
      status,
      errorType,
      workflowType,
      tenantId,
      resolutionMethod,
      dateRange,
      costImpact,
      includeResolved
    })

    // Sort incidents
    const sortedIncidents = sortIncidents(filteredIncidents, sortBy, sortOrder)

    // Apply pagination
    const paginatedIncidents = sortedIncidents.slice(offset, offset + limit)

    // Calculate statistics if requested
    let statistics = undefined
    if (includeStatistics) {
      statistics = calculateIncidentStatistics(filteredIncidents)
    }

    const response = {
      incidents: paginatedIncidents,
      pagination: {
        total: filteredIncidents.length,
        offset,
        limit,
        hasMore: offset + limit < filteredIncidents.length
      },
      statistics
    }

    logger.info('Incidents retrieved successfully', {
      totalIncidents: allIncidents.length,
      filteredIncidents: filteredIncidents.length,
      returnedIncidents: paginatedIncidents.length,
      includeStatistics
    })

    return {
      status: 200,
      body: response
    }

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    
    logger.error('Failed to retrieve incidents', {
      error: errorMessage,
      stack: error instanceof Error ? error.stack : undefined,
      query
    })

    return {
      status: 500,
      body: {
        error: 'Failed to retrieve incidents',
        details: errorMessage
      }
    }
  }
}

/**
 * Get all incidents from state management
 */
async function getAllIncidents(state: any, logger: any): Promise<any[]> {
  try {
    const incidentsGroup = await state.getGroup('incidents') || {}
    return Object.values(incidentsGroup)
  } catch (error) {
    logger.error('Failed to get incidents from state', {
      error: error instanceof Error ? error.message : 'Unknown error'
    })
    return []
  }
}

/**
 * Apply filters to incident list
 */
function applyIncidentFilters(incidents: any[], filters: any): any[] {
  return incidents.filter(incident => {
    // Status filter
    if (filters.status && !filters.status.includes(incident.status)) {
      return false
    }

    // Error type filter
    if (filters.errorType && !filters.errorType.includes(incident.errorType)) {
      return false
    }

    // Workflow type filter
    if (filters.workflowType && !filters.workflowType.includes(incident.affectedWorkflowType)) {
      return false
    }

    // Tenant ID filter (check affected workflows)
    if (filters.tenantId) {
      // In a real implementation, we'd need to look up workflow tenant IDs
      // For now, we'll skip this filter
    }

    // Resolution method filter
    if (filters.resolutionMethod && incident.resolutionMethod && 
        !filters.resolutionMethod.includes(incident.resolutionMethod)) {
      return false
    }

    // Include resolved filter
    if (!filters.includeResolved && incident.status === 'RESOLVED') {
      return false
    }

    // Date range filter
    if (filters.dateRange) {
      const incidentDate = new Date(incident.detectedAt)
      const startDate = new Date(filters.dateRange.start)
      const endDate = new Date(filters.dateRange.end)
      
      if (incidentDate < startDate || incidentDate > endDate) {
        return false
      }
    }

    // Cost impact filter
    if (filters.costImpact) {
      if (filters.costImpact.minSaved && incident.costSaved < filters.costImpact.minSaved) {
        return false
      }
      if (filters.costImpact.maxSaved && incident.costSaved > filters.costImpact.maxSaved) {
        return false
      }
      if (filters.costImpact.minPrevented && incident.costPrevented < filters.costImpact.minPrevented) {
        return false
      }
      if (filters.costImpact.maxPrevented && incident.costPrevented > filters.costImpact.maxPrevented) {
        return false
      }
    }

    return true
  })
}

/**
 * Sort incidents by specified criteria
 */
function sortIncidents(incidents: any[], sortBy: string, sortOrder: string): any[] {
  return incidents.sort((a, b) => {
    let aValue: any
    let bValue: any

    switch (sortBy) {
      case 'detectedAt':
        aValue = new Date(a.detectedAt).getTime()
        bValue = new Date(b.detectedAt).getTime()
        break
      case 'resolvedAt':
        aValue = a.resolvedAt ? new Date(a.resolvedAt).getTime() : 0
        bValue = b.resolvedAt ? new Date(b.resolvedAt).getTime() : 0
        break
      case 'costSaved':
        aValue = a.costSaved || 0
        bValue = b.costSaved || 0
        break
      case 'affectedWorkflows':
        aValue = a.affectedWorkflowIds?.length || 0
        bValue = b.affectedWorkflowIds?.length || 0
        break
      default:
        aValue = new Date(a.detectedAt).getTime()
        bValue = new Date(b.detectedAt).getTime()
    }

    if (sortOrder === 'asc') {
      return aValue - bValue
    } else {
      return bValue - aValue
    }
  })
}

/**
 * Calculate incident statistics
 */
function calculateIncidentStatistics(incidents: any[]): any {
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

  // Calculate total costs
  const totalCostSaved = incidents.reduce((sum, i) => sum + (i.costSaved || 0), 0)
  const totalCostPrevented = incidents.reduce((sum, i) => sum + (i.costPrevented || 0), 0)

  // Resolution method breakdown
  const resolutionMethodBreakdown: Record<string, number> = {}
  incidents.forEach(incident => {
    if (incident.resolutionMethod) {
      resolutionMethodBreakdown[incident.resolutionMethod] = 
        (resolutionMethodBreakdown[incident.resolutionMethod] || 0) + 1
    }
  })

  // Error type breakdown
  const errorTypeBreakdown: Record<string, number> = {}
  incidents.forEach(incident => {
    errorTypeBreakdown[incident.errorType] = 
      (errorTypeBreakdown[incident.errorType] || 0) + 1
  })

  return {
    totalIncidents,
    activeIncidents,
    resolvedIncidents,
    escalatedIncidents,
    avgResolutionTime: Math.round(avgResolutionTime),
    totalCostSaved: Math.round(totalCostSaved * 100) / 100,
    totalCostPrevented: Math.round(totalCostPrevented * 100) / 100,
    resolutionMethodBreakdown,
    errorTypeBreakdown
  }
}