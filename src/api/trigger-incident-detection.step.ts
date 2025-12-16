import type { ApiRouteConfig, Handlers } from 'motia'
import { z } from 'zod'
import { monitoringService } from '../services/monitoring/index.js'
import { coreMiddleware } from '../middlewares/core.middleware.js'
import type { StepFailedEvent } from '../types/events.js'

export const config: ApiRouteConfig = {
  name: 'TriggerIncidentDetection',
  type: 'api',
  method: 'POST',
  path: '/incidents/detect',
  description: 'Manually triggers incident detection for testing and debugging',
  middleware: [coreMiddleware],
  emits: ['incident-detected'],
  flows: ['incident-management', 'testing'],
  bodySchema: z.object({
    forceDetection: z.boolean().optional().default(false),
    windowMinutes: z.number().min(1).max(60).optional().default(5)
  }),
  responseSchema: {
    200: z.object({
      incidentsDetected: z.number(),
      totalFailures: z.number(),
      groupsAnalyzed: z.number(),
      incidents: z.array(z.object({
        incidentId: z.string(),
        signature: z.string(),
        errorType: z.string(),
        affectedWorkflows: z.number()
      }))
    })
  }
}

export const handler: Handlers['TriggerIncidentDetection'] = async (req, { emit, logger, state }) => {
  const { forceDetection, windowMinutes } = req.body

  logger.info('Manual incident detection triggered', {
    forceDetection,
    windowMinutes
  })

  try {
    // Query recent events
    const recentStepFailures = await state.getGroup<StepFailedEvent>('step-failures') || []
    const recentBudgetFailures = await state.getGroup('budget-failures') || []

    // Filter to events within the specified window
    const filteredStepFailures = monitoringService.filterRecentEvents(recentStepFailures, windowMinutes)
    const filteredBudgetFailures = monitoringService.filterRecentEvents(recentBudgetFailures, windowMinutes)

    logger.info('Events retrieved for manual detection', {
      stepFailures: filteredStepFailures.length,
      budgetFailures: filteredBudgetFailures.length,
      windowMinutes
    })

    // Detect incidents
    const detectionResult = monitoringService.detectIncidents(
      filteredStepFailures,
      filteredBudgetFailures,
      forceDetection ? 1 : 3 // Lower threshold if forced
    )

    const newIncidents = []

    // Process each detected incident
    for (const incident of detectionResult.incidents) {
      // Validate incident data
      if (!monitoringService.validateIncidentData(incident)) {
        logger.warn('Invalid incident data detected, skipping', {
          incidentId: incident.incidentId,
          signature: incident.signature
        })
        continue
      }

      // Check if incident already exists (unless forced)
      if (!forceDetection) {
        const existingIncident = await state.get('incidents', incident.signature)
        if (existingIncident) {
          logger.info('Incident already exists, skipping', {
            signature: incident.signature,
            existingIncidentId: existingIncident.incidentId
          })
          continue
        }
      }

      // Store new incident
      await state.set('incidents', incident.signature, incident)

      logger.info('Incident detected and stored', {
        incidentId: incident.incidentId,
        signature: incident.signature,
        errorType: incident.errorType,
        affectedWorkflows: incident.affectedWorkflowIds.length
      })

      // Emit INCIDENT_DETECTED event (Requirement 2.3)
      await emit({
        topic: 'incident-detected',
        data: {
          incidentId: incident.incidentId,
          signature: incident.signature,
          affectedWorkflowIds: incident.affectedWorkflowIds,
          errorType: incident.errorType,
          errorDetails: `${incident.errorType} in ${incident.affectedWorkflowType} workflows`,
          affectedStepCode: '' // Will be populated by strategy generator
        }
      })

      newIncidents.push({
        incidentId: incident.incidentId,
        signature: incident.signature,
        errorType: incident.errorType,
        affectedWorkflows: incident.affectedWorkflowIds.length
      })

      logger.info('INCIDENT_DETECTED event emitted', {
        incidentId: incident.incidentId,
        affectedWorkflows: incident.affectedWorkflowIds.length
      })
    }

    logger.info('Manual incident detection completed', {
      incidentsDetected: detectionResult.incidents.length,
      newIncidents: newIncidents.length
    })

    return {
      status: 200,
      body: {
        incidentsDetected: detectionResult.incidents.length,
        totalFailures: detectionResult.totalFailures,
        groupsAnalyzed: detectionResult.groupsAnalyzed,
        incidents: newIncidents
      }
    }

  } catch (error) {
    logger.error('Manual incident detection failed', {
      error: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? error.stack : undefined
    })

    throw error
  }
}