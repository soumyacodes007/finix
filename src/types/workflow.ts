import { z } from 'zod'

// Workflow status
export const WorkflowStatusSchema = z.enum(['RUNNING', 'PAUSED', 'COMPLETED', 'FAILED'])
export type WorkflowStatus = z.infer<typeof WorkflowStatusSchema>

// Workflow snapshot
export const WorkflowSnapshotSchema = z.object({
  workflowId: z.string(),
  snapshotId: z.string(),
  state: z.record(z.string(), z.any()), // Flexible state storage
  currentStep: z.string(),
  stepHistory: z.array(z.string()),
  createdAt: z.string(),
  incidentId: z.string().optional()
})

export type WorkflowSnapshot = z.infer<typeof WorkflowSnapshotSchema>

// Workflow pause input
export const WorkflowPauseInputSchema = z.object({
  incidentId: z.string(),
  signature: z.string(),
  affectedWorkflowIds: z.array(z.string()),
  errorType: z.string()
})

export type WorkflowPauseInput = z.infer<typeof WorkflowPauseInputSchema>

// Workflow resume input
export const WorkflowResumeInputSchema = z.object({
  incidentId: z.string(),
  affectedWorkflowIds: z.array(z.string()),
  patchApplied: z.boolean().default(false),
  resolutionMethod: z.enum(['antibody', 'race_winner', 'manual']).optional()
})

export type WorkflowResumeInput = z.infer<typeof WorkflowResumeInputSchema>

// Bulk operation result
export const BulkOperationResultSchema = z.object({
  incidentId: z.string(),
  operation: z.enum(['pause', 'resume']),
  totalWorkflows: z.number(),
  successfulWorkflows: z.number(),
  failedWorkflows: z.number(),
  completedAt: z.string()
})

export type BulkOperationResult = z.infer<typeof BulkOperationResultSchema>