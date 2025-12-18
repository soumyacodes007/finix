import type { ApiRouteConfig } from 'motia'
import { z } from 'zod'

/**
 * API endpoint for manual incident resolution
 * Provides manual intervention capabilities for escalated incidents
 * Requirements: 2.1, 10.5
 */
export const config: ApiRouteConfig = {
  name: 'ResolveIncident',
  type: 'api',
  method: 'POST',
  path: '/incidents/:incidentId/resolve',
  description: 'Manually resolve an incident with custom resolution strategy',
  flows: ['incident-management'],
  emits: ['incident-resolved-manually'],
  bodySchema: z.object({
    resolutionMethod: z.enum(['manual_fix', 'configuration_change', 'budget_increase', 'workflow_restart', 'escalate_further']),
    resolution: z.object({
      description: z.string().min(10).max(1000),
      configurationChanges: z.record(z.string(), z.any()).optional(),
      budgetIncrease: z.number().min(0).optional(),
      workflowActions: z.array(z.object({
        workflowId: z.string(),
        action: z.enum(['restart', 'resume', 'terminate', 'modify'])
      })).optional(),
      preventionMeasures: z.string().max(500).optional()
    }),
    createAntibody: z.boolean().default(false),
    antibodyDetails: z.object({
      strategyCode: z.string(),
      confidence: z.number().min(0).max(1),
      description: z.string().max(200)
    }).optional(),
    resolvedBy: z.string().min(1).max(100),
    metadata: z.record(z.string(), z.string()).optional()
  }),
  responseSchema: {
    200: z.object({
      incidentId: z.string(),
      status: z.enum(['RESOLVED']),
      resolvedAt: z.string(),
      resolutionMethod: z.string(),
      resolutionDuration: z.number(),
      affectedWorkflows: z.object({
        total: z.number(),
        resolved: z.number(),
        failed: z.number()
      }),
      costImpact: z.object({
        saved: z.number(),
        prevented: z.number()
      }),
      antibodyCreated: z.boolean(),
      antibodyId: z.string().optional()
    }),
    404: z.object({ error: z.string() }),
    409: z.object({ error: z.string(), currentStatus: z.string() }),
    500: z.object({ error: z.string() })
  }
}

export const handler = async (req: any, { logger, state, emit }: any) => {
  const { incidentId } = req.pathParams || req.params || {}
  const { resolutionMethod, resolution, createAntibody, antibodyDetails, resolvedBy, metadata } = req.body

  logger.info('Manual incident resolution requested', {
    incidentId,
    resolutionMethod,
    resolvedBy,
    createAntibody
  })

  try {
    // Get incident
    const incident = await getIncidentBySignature(incidentId, state)
    if (!incident) {
      return {
        status: 404,
        body: {
          error: `Incident not found: ${incidentId}`
        }
      }
    }

    // Check if incident can be manually resolved
    if (!canManuallyResolve(incident.status)) {
      return {
        status: 409,
        body: {
          error: `Cannot manually resolve incident in ${incident.status} status`,
          currentStatus: incident.status
        }
      }
    }

    const resolutionStartTime = Date.now()

    // Apply resolution based on method
    const resolutionResult = await applyResolution(
      incident,
      resolutionMethod,
      resolution,
      state,
      logger
    )

    if (!resolutionResult.success) {
      return {
        status: 500,
        body: {
          error: 'Failed to apply resolution',
          details: resolutionResult.error
        }
      }
    }

    // Create antibody if requested
    let antibodyId: string | undefined
    if (createAntibody && antibodyDetails) {
      const antibodyResult = await createAntibodyFromResolution(
        incident,
        antibodyDetails,
        resolvedBy,
        state,
        logger
      )
      
      if (antibodyResult.success) {
        antibodyId = antibodyResult.antibodyId
      } else {
        logger.warn('Failed to create antibody from manual resolution', {
          incidentId,
          error: antibodyResult.error
        })
      }
    }

    // Update incident status
    const resolvedAt = new Date().toISOString()
    const resolutionDuration = Date.now() - resolutionStartTime
    
    incident.status = 'RESOLVED'
    incident.resolvedAt = resolvedAt
    incident.resolutionMethod = 'manual'
    incident.resolutionDurationMs = resolutionDuration
    incident.resolvedBy = resolvedBy
    incident.manualResolution = {
      method: resolutionMethod,
      description: resolution.description,
      appliedAt: resolvedAt,
      metadata: metadata || {}
    }

    if (antibodyId) {
      incident.createdAntibodyId = antibodyId
    }

    // Store updated incident
    await state.set('incidents', incident.signature, incident)

    // Calculate cost impact
    const costImpact = calculateResolutionCostImpact(incident, resolutionResult)

    // Emit manual resolution event
    await emit({
      topic: 'incident-resolved-manually',
      data: {
        incidentId,
        signature: incident.signature,
        resolvedAt,
        resolutionMethod,
        resolvedBy,
        affectedWorkflowIds: incident.affectedWorkflowIds,
        costImpact,
        antibodyCreated: !!antibodyId,
        antibodyId
      }
    })

    logger.info('Incident resolved manually', {
      incidentId,
      resolutionMethod,
      resolvedBy,
      resolutionDuration,
      affectedWorkflows: incident.affectedWorkflowIds?.length || 0,
      antibodyCreated: !!antibodyId
    })

    return {
      status: 200,
      body: {
        incidentId,
        status: 'RESOLVED' as const,
        resolvedAt,
        resolutionMethod,
        resolutionDuration,
        affectedWorkflows: {
          total: incident.affectedWorkflowIds?.length || 0,
          resolved: resolutionResult.resolvedWorkflows || 0,
          failed: resolutionResult.failedWorkflows || 0
        },
        costImpact: {
          saved: costImpact.saved,
          prevented: costImpact.prevented
        },
        antibodyCreated: !!antibodyId,
        antibodyId
      }
    }

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    
    logger.error('Failed to resolve incident manually', {
      incidentId,
      error: errorMessage,
      stack: error instanceof Error ? error.stack : undefined
    })

    return {
      status: 500,
      body: {
        error: 'Failed to resolve incident manually',
        details: errorMessage
      }
    }
  }
}

/**
 * Get incident by ID or signature
 */
async function getIncidentBySignature(incidentId: string, state: any): Promise<any | null> {
  try {
    // Try to get by signature first
    let incident = await state.get('incidents', incidentId)
    
    if (!incident) {
      // Search by incident ID in all incidents
      const allIncidents = await state.getGroup('incidents') || {}
      incident = Object.values(allIncidents).find((i: any) => i.incidentId === incidentId)
    }

    return incident || null
  } catch {
    return null
  }
}

/**
 * Check if incident can be manually resolved
 */
function canManuallyResolve(status: string): boolean {
  const resolvableStatuses = ['DETECTED', 'RACING', 'ESCALATED']
  return resolvableStatuses.includes(status)
}

/**
 * Apply resolution based on method
 */
async function applyResolution(
  incident: any,
  method: string,
  resolution: any,
  state: any,
  logger: any
): Promise<{ success: boolean; resolvedWorkflows?: number; failedWorkflows?: number; error?: string }> {
  try {
    let resolvedWorkflows = 0
    let failedWorkflows = 0

    switch (method) {
      case 'manual_fix':
        // Apply manual configuration changes
        if (resolution.configurationChanges) {
          const configResult = await applyConfigurationChanges(
            incident.affectedWorkflowIds || [],
            resolution.configurationChanges,
            state,
            logger
          )
          resolvedWorkflows = configResult.success
          failedWorkflows = configResult.failed
        }
        break

      case 'configuration_change':
        // Similar to manual_fix but specifically for config changes
        if (resolution.configurationChanges) {
          const configResult = await applyConfigurationChanges(
            incident.affectedWorkflowIds || [],
            resolution.configurationChanges,
            state,
            logger
          )
          resolvedWorkflows = configResult.success
          failedWorkflows = configResult.failed
        }
        break

      case 'budget_increase':
        // Increase budget for affected workflows
        if (resolution.budgetIncrease && resolution.budgetIncrease > 0) {
          const budgetResult = await increaseBudgetForWorkflows(
            incident.affectedWorkflowIds || [],
            resolution.budgetIncrease,
            state,
            logger
          )
          resolvedWorkflows = budgetResult.success
          failedWorkflows = budgetResult.failed
        }
        break

      case 'workflow_restart':
        // Restart affected workflows
        if (resolution.workflowActions) {
          const actionResult = await executeWorkflowActions(
            resolution.workflowActions,
            state,
            logger
          )
          resolvedWorkflows = actionResult.success
          failedWorkflows = actionResult.failed
        }
        break

      case 'escalate_further':
        // Mark for further escalation
        incident.escalationLevel = (incident.escalationLevel || 0) + 1
        incident.escalationReason = resolution.description
        resolvedWorkflows = 0
        failedWorkflows = 0
        break

      default:
        throw new Error(`Unknown resolution method: ${method}`)
    }

    return { success: true, resolvedWorkflows, failedWorkflows }

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    logger.error('Failed to apply resolution', {
      method,
      error: errorMessage
    })
    return { success: false, error: errorMessage }
  }
}

/**
 * Apply configuration changes to workflows
 */
async function applyConfigurationChanges(
  workflowIds: string[],
  changes: Record<string, any>,
  state: any,
  logger: any
): Promise<{ success: number; failed: number }> {
  let success = 0
  let failed = 0

  for (const workflowId of workflowIds) {
    try {
      const workflow = await state.get('workflows', workflowId)
      if (workflow) {
        // Apply configuration changes
        workflow.configuration = { ...workflow.configuration, ...changes }
        workflow.lastUpdated = new Date().toISOString()
        workflow.updatedBy = 'manual-resolution'
        
        await state.set('workflows', workflowId, workflow)
        success++
      } else {
        failed++
      }
    } catch (error) {
      logger.error('Failed to apply config changes to workflow', {
        workflowId,
        error: error instanceof Error ? error.message : 'Unknown error'
      })
      failed++
    }
  }

  return { success, failed }
}

/**
 * Increase budget for workflows
 */
async function increaseBudgetForWorkflows(
  workflowIds: string[],
  increaseAmount: number,
  state: any,
  logger: any
): Promise<{ success: number; failed: number }> {
  let success = 0
  let failed = 0

  for (const workflowId of workflowIds) {
    try {
      const budget = await state.get('budgets', workflowId)
      if (budget) {
        budget.allocatedBudget += increaseAmount
        budget.lastUpdated = new Date().toISOString()
        budget.updatedBy = 'manual-resolution'
        
        await state.set('budgets', workflowId, budget)
        success++
      } else {
        failed++
      }
    } catch (error) {
      logger.error('Failed to increase budget for workflow', {
        workflowId,
        error: error instanceof Error ? error.message : 'Unknown error'
      })
      failed++
    }
  }

  return { success, failed }
}

/**
 * Execute workflow actions
 */
async function executeWorkflowActions(
  actions: Array<{ workflowId: string; action: string }>,
  state: any,
  logger: any
): Promise<{ success: number; failed: number }> {
  let success = 0
  let failed = 0

  for (const action of actions) {
    try {
      const workflow = await state.get('workflows', action.workflowId)
      if (workflow) {
        // Update workflow status based on action
        const newStatus = getStatusForAction(action.action)
        
        await state.set('workflow-status', action.workflowId, {
          workflowId: action.workflowId,
          status: newStatus,
          lastUpdated: new Date().toISOString(),
          updatedBy: 'manual-resolution',
          action: action.action
        })
        
        success++
      } else {
        failed++
      }
    } catch (error) {
      logger.error('Failed to execute workflow action', {
        workflowId: action.workflowId,
        action: action.action,
        error: error instanceof Error ? error.message : 'Unknown error'
      })
      failed++
    }
  }

  return { success, failed }
}

/**
 * Get status for workflow action
 */
function getStatusForAction(action: string): string {
  const statusMap = {
    'restart': 'STARTING',
    'resume': 'RUNNING',
    'terminate': 'STOPPED',
    'modify': 'PAUSED'
  }
  
  return statusMap[action as keyof typeof statusMap] || 'UNKNOWN'
}

/**
 * Create antibody from manual resolution
 */
async function createAntibodyFromResolution(
  incident: any,
  antibodyDetails: any,
  resolvedBy: string,
  state: any,
  logger: any
): Promise<{ success: boolean; antibodyId?: string; error?: string }> {
  try {
    const antibodyId = `antibody-manual-${incident.incidentId}-${Date.now()}`
    
    const antibody = {
      antibodyId,
      incidentSignature: incident.signature,
      strategyCode: antibodyDetails.strategyCode,
      confidenceScore: antibodyDetails.confidence,
      timesApplied: 0,
      successRate: 1.0, // Start with 100% since it's manually created
      avgRecoveryTimeMs: incident.resolutionDurationMs || 0,
      createdAt: new Date().toISOString(),
      createdBy: resolvedBy,
      creationMethod: 'manual_resolution',
      description: antibodyDetails.description,
      lastUsedAt: null
    }

    await state.set('antibodies', antibodyId, antibody)

    logger.info('Antibody created from manual resolution', {
      antibodyId,
      incidentSignature: incident.signature,
      confidence: antibodyDetails.confidence,
      createdBy: resolvedBy
    })

    return { success: true, antibodyId }

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    logger.error('Failed to create antibody from manual resolution', {
      incidentId: incident.incidentId,
      error: errorMessage
    })
    return { success: false, error: errorMessage }
  }
}

/**
 * Calculate cost impact of resolution
 */
function calculateResolutionCostImpact(incident: any, resolutionResult: any): { saved: number; prevented: number } {
  // Estimate cost saved by resolving the incident
  const affectedWorkflows = incident.affectedWorkflowIds?.length || 0
  const avgWorkflowCost = 5.0 // $5 average per workflow
  const saved = affectedWorkflows * avgWorkflowCost

  // Estimate cost prevented by preventing future similar incidents
  const prevented = saved * 2 // Assume prevention is 2x the immediate savings

  return {
    saved: Math.round(saved * 100) / 100,
    prevented: Math.round(prevented * 100) / 100
  }
}