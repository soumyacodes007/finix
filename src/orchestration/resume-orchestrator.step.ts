import type { EventConfig } from 'motia'
import { z } from 'zod'

export const config: EventConfig = {
  name: 'ResumeOrchestrator',
  type: 'event',
  flows: ['incident-management'],
  subscribes: ['patch-deployed', 'antibody-applied'],
  emits: ['bulk-resume-completed'],
  description: 'Resumes paused workflows from snapshots after incident resolution',
  input: z.object({
    incidentId: z.string(),
    affectedWorkflowIds: z.array(z.string()),
    signature: z.string().optional(),
    resolutionMethod: z.enum(['patch-deployed', 'antibody-applied']).optional(),
    patchDetails: z.string().optional()
  })
}

export const handler = async ({ data, emit, logger, state }: any) => {
  const { incidentId, affectedWorkflowIds, signature, resolutionMethod, patchDetails } = data

  logger.info('Bulk resume operation started', {
    incidentId,
    affectedWorkflows: affectedWorkflowIds.length,
    resolutionMethod
  })

  try {
    const resumeResults = []
    let successfulResumes = 0
    let failedResumes = 0

    // Process each affected workflow (Requirement 3.4)
    for (const workflowId of affectedWorkflowIds) {
      try {
        logger.info('Resuming workflow', { workflowId, incidentId })

        // Step 1: Get pause metadata to find snapshot
        const pauseMetadata = await state.get('paused-workflows', workflowId)
        if (!pauseMetadata) {
          throw new Error(`No pause metadata found for workflow ${workflowId}`)
        }

        // Step 2: Restore from snapshot (Requirement 3.4)
        const restoredState = await restoreWorkflowFromSnapshot(
          workflowId, 
          pauseMetadata.snapshotId, 
          state, 
          logger
        )
        
        // Step 3: Apply any patches if this is a patch-deployed resolution
        if (resolutionMethod === 'patch-deployed' && patchDetails) {
          await applyPatchToWorkflow(workflowId, patchDetails, state, logger)
        }
        
        // Step 4: Resume workflow execution from checkpoint (Requirement 3.4)
        await resumeWorkflowExecution(workflowId, restoredState, state, logger)
        
        // Step 5: Clean up pause metadata
        await state.delete('paused-workflows', workflowId)
        
        resumeResults.push({
          workflowId,
          status: 'success',
          snapshotId: pauseMetadata.snapshotId,
          resumedAt: new Date().toISOString()
        })
        
        successfulResumes++
        
        logger.info('Workflow resumed successfully', {
          workflowId,
          incidentId,
          snapshotId: pauseMetadata.snapshotId
        })

      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error'
        
        logger.error('Failed to resume workflow', {
          workflowId,
          incidentId,
          error: errorMessage,
          stack: error instanceof Error ? error.stack : undefined
        })
        
        resumeResults.push({
          workflowId,
          status: 'failed',
          error: errorMessage,
          attemptedAt: new Date().toISOString()
        })
        
        failedResumes++
      }
    }

    // Update incident status to resolved if all workflows resumed successfully
    if (signature) {
      const incident = await state.get('incidents', signature)
      if (incident) {
        incident.status = successfulResumes === affectedWorkflowIds.length ? 'RESOLVED' : 'ESCALATED'
        incident.resolvedAt = new Date().toISOString()
        incident.resolutionMethod = resolutionMethod || 'manual'
        incident.resumedWorkflows = successfulResumes
        incident.failedResumes = failedResumes
        await state.set('incidents', signature, incident)
      }
    }

    logger.info('Bulk resume operation completed', {
      incidentId,
      totalWorkflows: affectedWorkflowIds.length,
      successfulResumes,
      failedResumes
    })

    // Emit BULK_RESUME_COMPLETED event (Requirement 3.5)
    await emit({
      topic: 'bulk-resume-completed',
      data: {
        incidentId,
        signature,
        totalWorkflows: affectedWorkflowIds.length,
        successfulResumes,
        failedResumes,
        resumeResults,
        resolutionMethod,
        completedAt: new Date().toISOString()
      }
    })

    logger.info('BULK_RESUME_COMPLETED event emitted', {
      incidentId,
      successfulResumes,
      failedResumes
    })

  } catch (error) {
    logger.error('Bulk resume operation failed', {
      incidentId,
      error: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? error.stack : undefined
    })

    // Update incident status to indicate failure
    if (signature) {
      const incident = await state.get('incidents', signature)
      if (incident) {
        incident.status = 'ESCALATED'
        incident.escalationReason = 'Bulk resume operation failed'
        await state.set('incidents', signature, incident)
      }
    }

    // Emit escalation event
    await emit({
      topic: 'escalate-to-human',
      data: {
        incidentId,
        signature,
        reason: 'Bulk resume operation failed',
        error: error instanceof Error ? error.message : 'Unknown error',
        escalatedAt: new Date().toISOString()
      }
    })

    // Don't throw - let the system continue with other incidents
  }
}

/**
 * Restores workflow state from a previously captured snapshot
 * Implements Requirement 3.4: Restore from snapshots and continue execution from checkpoint
 */
async function restoreWorkflowFromSnapshot(
  workflowId: string,
  snapshotId: string,
  state: any,
  logger: any
): Promise<any> {
  try {
    // Retrieve the workflow snapshot
    const snapshot = await state.get('workflow-snapshots', snapshotId)
    if (!snapshot) {
      throw new Error(`Snapshot ${snapshotId} not found for workflow ${workflowId}`)
    }

    logger.info('Restoring workflow from snapshot', {
      workflowId,
      snapshotId,
      capturedAt: snapshot.capturedAt
    })

    // In a real implementation, this would restore the complete workflow state
    // including current step, variables, execution context, etc.
    const restoredState = {
      workflowId: snapshot.workflowId,
      currentStep: snapshot.currentStep,
      variables: snapshot.variables,
      executionContext: snapshot.executionContext,
      stepHistory: snapshot.stepHistory,
      restoredAt: new Date().toISOString(),
      restoredFromSnapshot: snapshotId
    }

    // Update workflow status to indicate restoration
    await state.set('workflow-status', workflowId, {
      workflowId,
      status: 'RESTORED',
      restoredAt: new Date().toISOString(),
      snapshotId
    })

    logger.info('Workflow state restored from snapshot', {
      workflowId,
      snapshotId
    })

    return restoredState

  } catch (error) {
    logger.error('Failed to restore workflow from snapshot', {
      workflowId,
      snapshotId,
      error: error instanceof Error ? error.message : 'Unknown error'
    })
    throw error
  }
}

/**
 * Applies a repair patch to the workflow configuration
 * Used when resuming after a patch-deployed resolution
 */
async function applyPatchToWorkflow(
  workflowId: string,
  patchDetails: string,
  state: any,
  logger: any
): Promise<void> {
  try {
    logger.info('Applying patch to workflow', { workflowId })

    // In a real implementation, this would apply the repair patch
    // to the workflow configuration or step definitions
    
    // Store patch application metadata
    const patchMetadata = {
      workflowId,
      patchDetails,
      appliedAt: new Date().toISOString(),
      source: 'immune_system_generated'
    }

    await state.set('applied-patches', `${workflowId}-${Date.now()}`, patchMetadata)

    logger.info('Patch applied to workflow', { workflowId })

  } catch (error) {
    logger.error('Failed to apply patch to workflow', {
      workflowId,
      error: error instanceof Error ? error.message : 'Unknown error'
    })
    throw error
  }
}

/**
 * Resumes workflow execution from the restored checkpoint
 * Implements Requirement 3.4: Continue execution from the checkpoint
 */
async function resumeWorkflowExecution(
  workflowId: string,
  restoredState: any,
  state: any,
  logger: any
): Promise<void> {
  try {
    // In a real implementation, this would send a resume signal to the workflow engine
    // to continue execution from the restored checkpoint
    
    // Update workflow status to RUNNING
    await state.set('workflow-status', workflowId, {
      workflowId,
      status: 'RUNNING',
      resumedAt: new Date().toISOString(),
      currentStep: restoredState.currentStep
    })

    logger.info('Workflow execution resumed', {
      workflowId,
      currentStep: restoredState.currentStep
    })

    // Placeholder for actual workflow engine integration
    // This might involve:
    // - Sending resume signals to the workflow engine
    // - Restoring execution context
    // - Continuing from the last checkpoint
    // - Applying any configuration changes from patches

  } catch (error) {
    logger.error('Failed to resume workflow execution', {
      workflowId,
      error: error instanceof Error ? error.message : 'Unknown error'
    })
    throw error
  }
}