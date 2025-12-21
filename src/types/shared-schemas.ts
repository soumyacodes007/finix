/**
 * Shared input schemas for event subscribers
 * 
 * These schemas ensure compatibility between multiple subscribers to the same topic.
 * Motia requires all subscribers to a topic to have identical input schemas.
 */
import { z } from 'zod'

/**
 * Shared schema for bulk-resume-completed topic subscribers
 * Used by: CostIntegration, AntibodyLearner
 */
export const BulkResumeCompletedInputSchema = z.object({
    incidentId: z.string().optional(),
    signature: z.string().optional(),
    totalWorkflows: z.number().optional(),
    successfulResumes: z.number().optional(),
    failedResumes: z.number().optional(),
    resumeResults: z.array(z.object({
        workflowId: z.string(),
        status: z.enum(['success', 'failed']),
        snapshotId: z.string().optional(),
        resumedAt: z.string().optional(),
        error: z.string().optional(),
        attemptedAt: z.string().optional()
    })).optional(),
    resolutionMethod: z.enum(['patch-deployed', 'antibody-applied', 'manual']).optional(),
    completedAt: z.string().optional()
})

/**
 * Shared schema for patch-deployed topic subscribers
 * Used by: CostIntegration, ResumeOrchestrator
 */
export const PatchDeployedInputSchema = z.object({
    incidentId: z.string().optional(),
    signature: z.string().optional(),
    strategyId: z.string().optional(),
    patchId: z.string().optional(),
    affectedWorkflowIds: z.array(z.string()).optional(),
    deploymentDurationMs: z.number().optional(),
    deployedAt: z.string().optional(),
    patchDetails: z.object({
        type: z.string(),
        configuration: z.any(),
        source: z.string()
    }).optional(),
    resolutionMethod: z.literal('patch-deployed').optional()
})

/**
 * Shared schema for antibody-applied topic subscribers
 * Used by: CostIntegration, ResumeOrchestrator
 */
export const AntibodyAppliedInputSchema = z.object({
    incidentId: z.string().optional(),
    signature: z.string().optional(),
    antibodyId: z.string().optional(),
    affectedWorkflowIds: z.array(z.string()).optional(),
    applicationDurationMs: z.number().optional(),
    appliedAt: z.string().optional(),
    totalCostSaved: z.number().optional(),
    antibodyDetails: z.object({
        confidenceScore: z.number(),
        timesApplied: z.number(),
        successRate: z.number(),
        strategyCode: z.string(),
        avgRecoveryTimeMs: z.number()
    }).optional(),
    resolutionMethod: z.literal('antibody-applied').optional()
})

/**
 * Shared schema for budget-exceeded topic subscribers
 * Used by: CostIntegration
 */
export const BudgetExceededInputSchema = z.object({
    workflowId: z.string().optional(),
    preventedCost: z.number().optional(),
    budgetType: z.enum(['workflow', 'workflow-type', 'tenant']).optional(),
    estimatedCost: z.number().optional(),
    remainingBudget: z.number().optional(),
    modelType: z.string().optional(),
    stepName: z.string().optional(),
    workflowType: z.string().optional()
})

/**
 * Pre-merged schema for multi-topic subscribers
 * MUST be used by both CostIntegration and ResumeOrchestrator for schema compatibility
 * Motia requires identical input schemas for subscribers to the same topic
 */
export const MultiTopicEventInputSchema = BulkResumeCompletedInputSchema
    .merge(BudgetExceededInputSchema)
    .merge(AntibodyAppliedInputSchema)
    .merge(PatchDeployedInputSchema)
    .extend({
        eventType: z.enum(['bulk-resume-completed', 'budget-exceeded', 'antibody-applied', 'patch-deployed']).optional()
    })
