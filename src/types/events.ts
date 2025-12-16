import { z } from 'zod'

// Event types for the AI Incident Commander system
export const EventTypeSchema = z.enum([
  'STEP_FAILED',
  'BUDGET_EXCEEDED',
  'INCIDENT_DETECTED',
  'BULK_PAUSE_COMPLETED',
  'STRATEGIES_GENERATED',
  'WINNER_SELECTED',
  'PATCH_DEPLOYED',
  'ANTIBODY_APPLIED',
  'BULK_RESUME_COMPLETED',
  'ESCALATE_TO_HUMAN'
])

export type EventType = z.infer<typeof EventTypeSchema>

// Step failed event
export const StepFailedEventSchema = z.object({
  workflowId: z.string(),
  stepName: z.string(),
  errorType: z.string(),
  errorMessage: z.string(),
  timestamp: z.string(),
  workflowType: z.string()
})

export type StepFailedEvent = z.infer<typeof StepFailedEventSchema>

// Bulk pause completed event
export const BulkPauseCompletedEventSchema = z.object({
  incidentId: z.string(),
  signature: z.string(),
  totalWorkflows: z.number(),
  successfulPauses: z.number(),
  failedPauses: z.number(),
  pauseResults: z.array(z.object({
    workflowId: z.string(),
    status: z.enum(['success', 'failed']),
    snapshotId: z.string().optional(),
    error: z.string().optional()
  })),
  errorType: z.string(),
  errorDetails: z.string(),
  completedAt: z.string()
})

export type BulkPauseCompletedEvent = z.infer<typeof BulkPauseCompletedEventSchema>

// Bulk resume completed event
export const BulkResumeCompletedEventSchema = z.object({
  incidentId: z.string(),
  signature: z.string().optional(),
  totalWorkflows: z.number(),
  successfulResumes: z.number(),
  failedResumes: z.number(),
  resumeResults: z.array(z.object({
    workflowId: z.string(),
    status: z.enum(['success', 'failed']),
    snapshotId: z.string().optional(),
    resumedAt: z.string().optional(),
    attemptedAt: z.string().optional(),
    error: z.string().optional()
  })),
  resolutionMethod: z.enum(['patch-deployed', 'antibody-applied', 'manual']).optional(),
  completedAt: z.string()
})

export type BulkResumeCompletedEvent = z.infer<typeof BulkResumeCompletedEventSchema>

// Generic event wrapper
export const SystemEventSchema = z.object({
  eventId: z.string(),
  eventType: EventTypeSchema,
  timestamp: z.string(),
  data: z.record(z.string(), z.any()),
  traceId: z.string().optional()
})

export type SystemEvent = z.infer<typeof SystemEventSchema>