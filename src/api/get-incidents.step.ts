import type { ApiRouteConfig, Handlers } from 'motia'
import { z } from 'zod'
import { IncidentSchema } from '../types/incident.js'
import { coreMiddleware } from '../middlewares/core.middleware.js'

export const config: ApiRouteConfig = {
  name: 'GetIncidents',
  type: 'api',
  method: 'GET',
  path: '/incidents',
  description: 'Retrieves all detected incidents with optional filtering',
  middleware: [coreMiddleware],
  emits: [],
  flows: ['incident-management'],
  queryParams: [
    { name: 'status', description: 'Filter by incident status' },
    { name: 'errorType', description: 'Filter by error type' },
    { name: 'limit', description: 'Maximum number of incidents to return' }
  ],
  responseSchema: {
    200: z.object({
      incidents: z.array(IncidentSchema),
      total: z.number(),
      filtered: z.number()
    })
  }
}

export const handler = async (req: any, { logger, state }: any) => {
  const { status, errorType, limit } = req.queryParams

  logger.info('Retrieving incidents', {
    status,
    errorType,
    limit
  })

  try {
    // Get all incidents from state
    const allIncidents = await state.getGroup('incidents') || []

    logger.info('Retrieved incidents from state', {
      totalIncidents: allIncidents.length
    })

    // Apply filters
    let filteredIncidents = allIncidents

    if (status) {
      filteredIncidents = filteredIncidents.filter((incident: any) => 
        incident.status === status
      )
    }

    if (errorType) {
      filteredIncidents = filteredIncidents.filter((incident: any) => 
        incident.errorType === errorType
      )
    }

    // Apply limit
    if (limit) {
      const limitNum = parseInt(limit as string, 10)
      if (!isNaN(limitNum) && limitNum > 0) {
        filteredIncidents = filteredIncidents.slice(0, limitNum)
      }
    }

    // Sort by detection time (most recent first)
    filteredIncidents.sort((a: any, b: any) => 
      new Date(b.detectedAt).getTime() - new Date(a.detectedAt).getTime()
    )

    logger.info('Incidents filtered and sorted', {
      totalIncidents: allIncidents.length,
      filteredIncidents: filteredIncidents.length,
      appliedFilters: { status, errorType, limit }
    })

    return {
      status: 200,
      body: {
        incidents: filteredIncidents,
        total: allIncidents.length,
        filtered: filteredIncidents.length
      }
    }

  } catch (error) {
    logger.error('Failed to retrieve incidents', {
      error: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? error.stack : undefined
    })

    throw error
  }
}