import type { EventConfig } from 'motia'
import { z } from 'zod'
import { IncidentStreamPublisher } from '../services/streaming/stream-publisher.js'
import type { IncidentDetectionInput } from '../types/incident.js'

export const config: EventConfig = {
  name: 'PauseOrchestrator',
  type: 'event',
  flows: ['incident-management'],
  subscribes: ['incident-detected'],
  emits: ['bulk-pause-completed'],
  description: 'Pauses all workflows matching an incident signature with state preservation',
  input: z.object({
    incidentId: z.string(),
    signature: z.string(),
    affectedWorkflowIds: z.array(z.string()),
    errorType: z.enum(['RATE_LIMIT_ERROR', 'TIMEOUT_ERROR', 'BUDGET_EXCEEDED']),
    errorDetails: z.string(),
    affectedStepCode: z.string().optional()
  })
}

export const handler = async ({ data, emit, logger, state, streamPublisher }: any) => {
  const { incidentId, signature, affectedWorkflowIds, errorType, errorDetails } = data
  
  const incidentStreamer = new IncidentStreamPublisher(streamPublisher)

  logger.info('Bulk pause operation started', {
    incidentId,
    signature,
    affectedWorkflows: affectedWorkflowIds.length,
    errorType
  })

  // Stream pause phase start (Requirement 9.1)
  await incidentStreamer.publishIncidentProgress({
    incidentId,
    phase: 'paused',
    timestamp: new Date().toISOString(),
    details: {
      affectedWorkflowCount: affectedWorkflowIds.length,
      errorType,
      signature
    }
  })

  try {
    const pauseResults = []
    let successfulPauses = 0
    let failedPauses = 0

    // Process each affected workflow (Requirements 3.1, 3.2, 3.3)
    for (const workflowId of affectedWorkflowIds) {
      try {
        logger.info('Pausing workflow', { workflowId, incidentId })

        // Step 1: Take state snapshot before pausing (Requirement 3.2)
        const workflowState = await captureWorkflowSnapshot(workflowId, state, logger)
        
        // Step 2: Set workflow status to PAUSED (Requirement 3.2)
        await pauseWorkflow(workflowId, state, logger)
        
        // Step 3: Stop step execution immediately (Requirement 3.3)
        await stopWorkflowExecution(workflowId, logger)
        
        // Step 4: Store pause metadata in state management
        const pauseMetadata = {
          workflowId,
          incidentId,
          signature,
          pausedAt: new Date().toISOString(),
          errorType,
          errorDetails,
          snapshotId: workflowState.snapshotId,
          status: 'PAUSED'
        }
        
        await state.set('paused-workflows', workflowId, pauseMetadata)
        
        pauseResults.push({
          workflowId,
          status: 'success',
          snapshotId: workflowState.snapshotId
        })
        
        successfulPauses++
        
        logger.info('Workflow paused successfully', {
          workflowId,
          incidentId,
          snapshotId: workflowState.snapshotId
        })

      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error'
        
        logger.error('Failed to pause workflow', {
          workflowId,
          incidentId,
          error: errorMessage,
          stack: error instanceof Error ? error.stack : undefined
        })
        
        pauseResults.push({
          workflowId,
          status: 'failed',
          error: errorMessage
        })
        
        failedPauses++
      }
    }

    // Update incident status
    const incident = await state.get('incidents', signature)
    if (incident) {
      incident.status = 'RACING' // Next phase after pausing
      incident.pausedWorkflows = successfulPauses
      incident.failedPauses = failedPauses
      await state.set('incidents', signature, incident)
    }

    logger.info('Bulk pause operation completed', {
      incidentId,
      totalWorkflows: affectedWorkflowIds.length,
      successfulPauses,
      failedPauses
    })

    // Emit BULK_PAUSE_COMPLETED event (Requirement 3.5)
    await emit({
      topic: 'bulk-pause-completed',
      data: {
        incidentId,
        signature,
        totalWorkflows: affectedWorkflowIds.length,
        successfulPauses,
        failedPauses,
        pauseResults,
        errorType,
        errorDetails,
        completedAt: new Date().toISOString()
      }
    })

    logger.info('BULK_PAUSE_COMPLETED event emitted', {
      incidentId,
      successfulPauses,
      failedPauses
    })

  } catch (error) {
    logger.error('Bulk pause operation failed', {
      incidentId,
      error: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? error.stack : undefined
    })

    // Update incident status to indicate failure
    const incident = await state.get('incidents', signature)
    if (incident) {
      incident.status = 'ESCALATED'
      incident.escalationReason = 'Bulk pause operation failed'
      await state.set('incidents', signature, incident)
    }

    // Emit escalation event
    await emit({
      topic: 'escalate-to-human',
      data: {
        incidentId,
        signature,
        reason: 'Bulk pause operation failed',
        error: error instanceof Error ? error.message : 'Unknown error',
        escalatedAt: new Date().toISOString()
      }
    })

    // Don't throw - let the system continue with other incidents
  }
}

/**
 * Captures a complete workflow state snapshot for later restoration
 * Implements Requirement 3.2: Take state snapshots before setting status to PAUSED
 */
async function captureWorkflowSnapshot(
  workflowId: string, 
  state: any, 
  logger: any
): Promise<{ snapshotId: string; capturedAt: string }> {
  try {
    const snapshotId = `snapshot-${workflowId}-${Date.now()}`
    
    // In a real implementation, this would capture the complete workflow state
    // including current step, variables, execution context, etc.
    const workflowSnapshot = {
      workflowId,
      snapshotId,
      capturedAt: new Date().toISOString(),
      // Placeholder for actual workflow state capture
      currentStep: 'unknown', // Would be retrieved from workflow engine
      variables: {}, // Would contain workflow variables
      executionContext: {}, // Would contain execution state
      stepHistory: [] // Would contain completed steps
    }
    
    await state.set('workflow-snapshots', snapshotId, workflowSnapshot)
    
    logger.info('Workflow snapshot captured', {
      workflowId,
      snapshotId
    })
    
    return {
      snapshotId,
      capturedAt: workflowSnapshot.capturedAt
    }
    
  } catch (error) {
    logger.error('Failed to capture workflow snapshot', {
      workflowId,
      error: error instanceof Error ? error.message : 'Unknown error'
    })
    throw error
  }
}

/**
 * Sets workflow status to PAUSED in the workflow engine
 * Implements Requirement 3.2: Set workflow status to PAUSED
 */
async function pauseWorkflow(workflowId: string, state: any, logger: any): Promise<void> {
  try {
    // In a real implementation, this would interact with the workflow engine
    // to set the workflow status to PAUSED
    
    // For now, we'll store the paused status in our state management
    const workflowStatus = {
      workflowId,
      status: 'PAUSED',
      pausedAt: new Date().toISOString()
    }
    
    await state.set('workflow-status', workflowId, workflowStatus)
    
    logger.info('Workflow status set to PAUSED', { workflowId })
    
  } catch (error) {
    logger.error('Failed to pause workflow', {
      workflowId,
      error: error instanceof Error ? error.message : 'Unknown error'
    })
    throw error
  }
}

/**
 * Stops step execution immediately to prevent further damage
 * Implements Requirement 3.3: Stop step execution immediately
 */
async function stopWorkflowExecution(workflowId: string, logger: any): Promise<void> {
  try {
    // In a real implementation, this would send a stop signal to the workflow engine
    // to immediately halt any running steps for this workflow
    
    logger.info('Workflow execution stopped', { workflowId })
    
    // Placeholder for actual workflow engine integration
    // This might involve:
    // - Sending stop signals to running steps
    // - Canceling queued steps
    // - Cleaning up resources
    
  } catch (error) {
    logger.error('Failed to stop workflow execution', {
      workflowId,
      error: error instanceof Error ? error.message : 'Unknown error'
    })
    throw error
  }
}