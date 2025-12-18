import type { ApiRouteConfig } from 'motia'
import { z } from 'zod'

/**
 * Debug endpoint to check state management directly
 * This is a temporary endpoint to debug antibody storage issues
 */
export const config: ApiRouteConfig = {
  name: 'DebugState',
  type: 'api',
  method: 'GET',
  path: '/debug/state/:group',
  description: 'Debug endpoint to check state management',
  emits: [],
  responseSchema: {
    200: z.object({
      group: z.string(),
      keys: z.array(z.string()),
      count: z.number(),
      data: z.record(z.string(), z.any())
    }),
    500: z.object({ error: z.string() })
  }
}

export const handler = async (req: any, { logger, state }: any) => {
  const { group } = req.pathParams || req.params || {}

  logger.info('Debug state request', { group })

  try {
    // Get the entire group
    const groupData = await state.getGroup(group) || {}
    const keys = Object.keys(groupData)
    
    logger.info('Debug state result', {
      group,
      keyCount: keys.length,
      keys: keys.slice(0, 10) // Log first 10 keys
    })

    // Also try to get individual items if we know some keys
    if (group === 'antibodies' && keys.length === 0) {
      // Try to find antibody IDs from incidents
      const incidentsGroup = await state.getGroup('incidents') || {}
      const incidents = Object.values(incidentsGroup) as any[]
      const resolvedIncidents = incidents.filter(i => i.status === 'RESOLVED' && i.createdAntibodyId)
      
      logger.info('Checking for antibodies from incidents', {
        resolvedIncidentsCount: resolvedIncidents.length,
        antibodyIds: resolvedIncidents.map(i => i.createdAntibodyId)
      })
      
      // Try to get each antibody individually
      for (const incident of resolvedIncidents) {
        try {
          const antibody = await state.get('antibodies', incident.createdAntibodyId)
          if (antibody) {
            groupData[incident.createdAntibodyId] = antibody
            logger.info('Found individual antibody', {
              antibodyId: incident.createdAntibodyId
            })
          } else {
            logger.warn('Antibody not found individually', {
              antibodyId: incident.createdAntibodyId
            })
          }
        } catch (error) {
          logger.error('Error getting individual antibody', {
            antibodyId: incident.createdAntibodyId,
            error: error instanceof Error ? error.message : 'Unknown error'
          })
        }
      }
    }

    return {
      status: 200,
      body: {
        group,
        keys: Object.keys(groupData),
        count: Object.keys(groupData).length,
        data: groupData
      }
    }

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    
    logger.error('Debug state failed', {
      group,
      error: errorMessage,
      stack: error instanceof Error ? error.stack : undefined
    })

    return {
      status: 500,
      body: {
        error: errorMessage
      }
    }
  }
}