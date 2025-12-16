import type { CronConfig, Handlers } from 'motia'
import { monitoringService } from '../services/monitoring/index.js'
import { IncidentStreamPublisher } from '../services/streaming/stream-publisher.js'
import type { StepFailedEvent } from '../types/events.js'

export const config: CronConfig = {
  name: 'IncidentMonitor',
  type: 'cron',
  cron: '*/30 * * * * *', // Every 30 seconds (Requirement 2.4)
  description: 'Monitors for incident patterns across workflow failures',
  emits: ['incident-detected'],
  flows: ['incident-management']
}

export const handler = async ({ emit, logger, state, streamPublisher }: any) => {
  logger.info('Incident monitoring cycle started')
  
  const incidentStreamer = new IncidentStreamPublisher(streamPublisher)

  try {
    // Query recent STEP_FAILED events (Requirement 2.4)
    const recentStepFailures = await state.getGroup('step-failures') || []
    
    // Query recent BUDGET_EXCEEDED events (Requirement 2.4)  
    const recentBudgetFailures = await state.getGroup('budget-failures') || []

    // Filter to events within the last 5 minutes monitoring window
    const filteredStepFailures = monitoringService.filterRecentEvents(recentStepFailures, 5)
    const filteredBudgetFailures = monitoringService.filterRecentEvents(recentBudgetFailures, 5)

    logger.info('Events retrieved for analysis', {
      stepFailures: filteredStepFailures.length,
      budgetFailures: filteredBudgetFailures.length,
      totalEvents: filteredStepFailures.length + filteredBudgetFailures.length
    })

    // Skip processing if no events to analyze
    if (filteredStepFailures.length === 0 && filteredBudgetFailures.length === 0) {
      logger.info('No recent failures to analyze, monitoring cycle complete')
      return
    }

    // Detect incidents from failure patterns (Requirements 2.1, 2.2, 2.5)
    const detectionResult = monitoringService.detectIncidents(
      filteredStepFailures as any,
      filteredBudgetFailures,
      3 // Threshold: 3+ failures = incident
    )

    logger.info('Incident detection completed', {
      incidentsDetected: detectionResult.incidents.length,
      totalFailures: detectionResult.totalFailures,
      groupsAnalyzed: detectionResult.groupsAnalyzed
    })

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

      // Check if incident already exists to avoid duplicates (Requirement 2.5)
      const existingIncident = await state.get('incidents', incident.signature)
      if (existingIncident) {
        logger.info('Incident already exists, skipping duplicate', {
          signature: incident.signature,
          existingIncidentId: existingIncident.incidentId
        })
        continue
      }

      // Store new incident
      await state.set('incidents', incident.signature, incident)

      logger.info('New incident detected and stored', {
        incidentId: incident.incidentId,
        signature: incident.signature,
        errorType: incident.errorType,
        affectedWorkflows: incident.affectedWorkflowIds.length,
        workflowType: incident.affectedWorkflowType
      })

      // Stream incident detection (Requirement 9.1)
      await incidentStreamer.publishIncidentProgress({
        incidentId: incident.incidentId,
        phase: 'detected',
        timestamp: new Date().toISOString(),
        details: {
          affectedWorkflowCount: incident.affectedWorkflowIds.length,
          errorType: incident.errorType,
          signature: incident.signature
        }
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

      logger.info('INCIDENT_DETECTED event emitted', {
        incidentId: incident.incidentId,
        affectedWorkflows: incident.affectedWorkflowIds.length
      })
    }

    // Clean up old events to prevent memory bloat
    await cleanupOldEvents(state, logger)

    logger.info('Incident monitoring cycle completed successfully', {
      incidentsDetected: detectionResult.incidents.length,
      newIncidents: detectionResult.incidents.filter(i => monitoringService.validateIncidentData(i)).length
    })

  } catch (error) {
    logger.error('Incident monitoring failed', {
      error: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? error.stack : undefined
    })

    // Don't throw - monitoring should continue on next cycle
  }
}

/**
 * Cleanup old events to prevent unbounded growth
 */
async function cleanupOldEvents(state: any, logger: any): Promise<void> {
  try {
    // Remove events older than 1 hour
    const cutoffTime = new Date(Date.now() - 60 * 60 * 1000)
    
    const stepFailures = await state.getGroup('step-failures') || []
    const budgetFailures = await state.getGroup('budget-failures') || []
    
    let cleanedStepFailures = 0
    let cleanedBudgetFailures = 0
    
    // Clean step failures
    for (const failure of stepFailures) {
      if (new Date(failure.timestamp) < cutoffTime) {
        await state.delete('step-failures', failure.workflowId + '-' + failure.timestamp)
        cleanedStepFailures++
      }
    }
    
    // Clean budget failures  
    for (const failure of budgetFailures) {
      if (new Date(failure.timestamp) < cutoffTime) {
        await state.delete('budget-failures', failure.workflowId + '-' + failure.timestamp)
        cleanedBudgetFailures++
      }
    }
    
    if (cleanedStepFailures > 0 || cleanedBudgetFailures > 0) {
      logger.info('Old events cleaned up', {
        stepFailuresRemoved: cleanedStepFailures,
        budgetFailuresRemoved: cleanedBudgetFailures
      })
    }
  } catch (error) {
    logger.warn('Event cleanup failed', {
      error: error instanceof Error ? error.message : 'Unknown error'
    })
  }
}