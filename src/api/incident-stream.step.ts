import type { ApiRouteConfig } from 'motia'
import { z } from 'zod'

/**
 * API endpoint for accessing real-time incident streams
 * Provides Server-Sent Events for live incident monitoring
 * Requirements: 9.1, 9.2, 9.3, 9.4, 9.5
 */
export const config: ApiRouteConfig = {
  name: 'IncidentStream',
  type: 'api',
  method: 'GET',
  path: '/incidents/stream',
  description: 'Server-Sent Events stream for real-time incident monitoring',
  emits: [],
  queryParams: [
    { name: 'incidentId', description: 'Filter by specific incident ID' },
    { name: 'phase', description: 'Filter by incident phase' },
    { name: 'workflowType', description: 'Filter by workflow type' }
  ],
  responseSchema: {
    200: z.object({
      message: z.string(),
      streamUrl: z.string()
    })
  }
}

export const handler = async (req: any, { logger, streamPublisher }: any) => {
  const { incidentId, phase, streamType } = req.query || {}

  logger.info('Incident stream requested', {
    incidentId,
    phase,
    streamType
  })

  try {
    // Set up Server-Sent Events headers
    const headers = {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Cache-Control'
    }

    // Create stream response
    const streamResponse = {
      headers,
      body: createIncidentStreamBody(streamPublisher, {
        incidentId,
        phase,
        streamType
      }, logger)
    }

    return {
      status: 200,
      ...streamResponse
    }

  } catch (error) {
    logger.error('Failed to create incident stream', {
      error: error instanceof Error ? error.message : 'Unknown error',
      incidentId,
      phase,
      streamType
    })

    return {
      status: 500,
      body: {
        error: 'Failed to create incident stream',
        details: error instanceof Error ? error.message : 'Unknown error'
      }
    }
  }
}

/**
 * Creates the Server-Sent Events stream body
 */
function createIncidentStreamBody(
  streamPublisher: any,
  filters: {
    incidentId?: string
    phase?: string
    streamType?: string
  },
  logger: any
): AsyncIterable<string> {
  return {
    async *[Symbol.asyncIterator]() {
      logger.info('Starting incident stream', { filters })

      try {
        // Send initial connection message
        yield `data: ${JSON.stringify({
          type: 'connection',
          message: 'Connected to incident stream',
          timestamp: new Date().toISOString(),
          filters
        })}\n\n`

        // Subscribe to relevant streams based on streamType
        const streamNames = getStreamNames(filters.streamType)
        
        for (const streamName of streamNames) {
          const stream = streamPublisher.subscribe(streamName)
          
          for await (const event of stream) {
            // Apply filters
            if (shouldIncludeEvent(event, filters)) {
              yield `data: ${JSON.stringify({
                type: 'event',
                stream: streamName,
                data: event,
                timestamp: new Date().toISOString()
              })}\n\n`
            }
          }
        }

      } catch (error) {
        logger.error('Stream error', {
          error: error instanceof Error ? error.message : 'Unknown error',
          filters
        })

        yield `data: ${JSON.stringify({
          type: 'error',
          message: 'Stream error occurred',
          error: error instanceof Error ? error.message : 'Unknown error',
          timestamp: new Date().toISOString()
        })}\n\n`
      }
    }
  }
}

/**
 * Determines which streams to subscribe to based on streamType filter
 */
function getStreamNames(streamType?: string): string[] {
  switch (streamType) {
    case 'progress':
      return ['incidentProgress']
    case 'racing':
      return ['strategyRacing']
    case 'healing':
      return ['antibodyHealing']
    case 'cost':
      return ['costMetrics']
    default:
      // Subscribe to all streams if no specific type requested
      return ['incidentProgress', 'strategyRacing', 'antibodyHealing', 'costMetrics']
  }
}

/**
 * Determines if an event should be included based on filters
 */
function shouldIncludeEvent(
  event: any,
  filters: {
    incidentId?: string
    phase?: string
    streamType?: string
  }
): boolean {
  // Filter by incident ID if specified
  if (filters.incidentId && event.incidentId !== filters.incidentId) {
    return false
  }

  // Filter by phase if specified (only applies to progress events)
  if (filters.phase && event.phase && event.phase !== filters.phase) {
    return false
  }

  return true
}