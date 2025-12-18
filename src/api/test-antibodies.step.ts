import type { ApiRouteConfig } from 'motia'
import { z } from 'zod'

/**
 * Test endpoint to verify antibody retrieval
 */
export const config: ApiRouteConfig = {
  name: 'TestAntibodies',
  type: 'api',
  method: 'GET',
  path: '/test/antibodies',
  description: 'Test endpoint to verify antibody retrieval',
  emits: [],
  responseSchema: {
    200: z.object({
      success: z.boolean(),
      count: z.number(),
      antibodies: z.array(z.any()),
      debug: z.any()
    }),
    500: z.object({ error: z.string() })
  }
}

export const handler = async (req: any, { logger, state }: any) => {
  logger.info('Test antibodies endpoint called')

  try {
    // Use exact same logic as debug endpoint
    const antibodiesGroup = await state.getGroup('antibodies') || {}
    
    let antibodies: any[] = []
    if (Array.isArray(antibodiesGroup)) {
      antibodies = antibodiesGroup
    } else {
      antibodies = Object.values(antibodiesGroup)
    }
    
    // Filter valid antibodies
    const validAntibodies = antibodies.filter(a => a && a.antibodyId)
    
    logger.info('Test antibodies result', {
      groupType: Array.isArray(antibodiesGroup) ? 'array' : 'object',
      rawCount: antibodies.length,
      validCount: validAntibodies.length,
      antibodyIds: validAntibodies.map(a => a.antibodyId)
    })

    return {
      status: 200,
      body: {
        success: true,
        count: validAntibodies.length,
        antibodies: validAntibodies,
        debug: {
          groupType: Array.isArray(antibodiesGroup) ? 'array' : 'object',
          rawCount: antibodies.length,
          validCount: validAntibodies.length
        }
      }
    }

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    
    logger.error('Test antibodies failed', {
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