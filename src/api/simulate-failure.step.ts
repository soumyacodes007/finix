import type { ApiRouteConfig, Handlers } from 'motia'
import { z } from 'zod'
import { coreMiddleware } from '../middlewares/core.middleware.js'
import type { StepFailedEvent } from '../types/events.js'

export const config: ApiRouteConfig = {
  name: 'SimulateFailure',
  type: 'api',
  method: 'POST',
  path: '/simulate/failure',
  description: 'Simulates step failures for testing incident detection',
  middleware: [coreMiddleware],
  emits: [],
  flows: ['testing'],
  bodySchema: z.object({
    workflowId: z.string().min(1, 'Workflow ID is required'),
    stepName: z.string().min(1, 'Step name is required'),
    errorType: z.string().min(1, 'Error type is required'),
    workflowType: z.string().min(1, 'Workflow type is required'),
    errorMessage: z.string().optional().default('Simulated failure for testing')
  }),
  responseSchema: {
    201: z.object({ 
      message: z.string(),
      failureId: z.string(),
      timestamp: z.string()
    })
  }
}

export const handler: Handlers['SimulateFailure'] = async (req, { logger, state }) => {
  const { workflowId, stepName, errorType, workflowType, errorMessage } = req.body

  logger.info('Simulating step failure', {
    workflowId,
    stepName,
    errorType,
    workflowType
  })

  try {
    // Create step failure event
    const stepFailure: StepFailedEvent = {
      workflowId,
      stepName,
      errorType,
      errorMessage,
      timestamp: new Date().toISOString(),
      workflowType
    }

    // Store in step-failures group for incident monitoring
    const failureId = `${workflowId}-${Date.now()}`
    await state.set('step-failures', failureId, stepFailure)

    logger.info('Step failure simulated and stored', {
      failureId,
      workflowId,
      stepName,
      errorType
    })

    return {
      status: 201,
      body: {
        message: 'Step failure simulated successfully',
        failureId,
        timestamp: stepFailure.timestamp
      }
    }

  } catch (error) {
    logger.error('Failed to simulate step failure', {
      workflowId,
      stepName,
      error: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? error.stack : undefined
    })

    throw error
  }
}