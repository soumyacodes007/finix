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

// Generic event wrapper
export const SystemEventSchema = z.object({
  eventId: z.string(),
  eventType: EventTypeSchema,
  timestamp: z.string(),
  data: z.record(z.any()),
  traceId: z.string().optional()
})

export type SystemEvent = z.infer<typeof SystemEventSchema>