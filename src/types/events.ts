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
  'STRATEGY_GENERATION_REQUESTED',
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

// Strategies generated event
export const StrategiesGeneratedEventSchema = z.object({
  incidentId: z.string(),
  signature: z.string(),
  strategies: z.array(z.object({
    strategyId: z.string(),
    incidentId: z.string(),
    type: z.enum(['MODEL_SWAP', 'TIMEOUT_ADJUSTMENT', 'RETRY_LOGIC', 'FALLBACK_IMPLEMENTATION', 'PARAMETER_TUNING']),
    description: z.string(),
    patchCode: z.string(),
    generationMethod: z.enum(['llm', 'template', 'antibody']),
    confidence: z.number(),
    estimatedCost: z.number().optional(),
    estimatedDuration: z.number().optional(),
    createdAt: z.string()
  })),
  generationMethod: z.enum(['llm', 'template', 'antibody']),
  totalStrategies: z.number(),
  generatedAt: z.string(),
  llmModel: z.string().optional(),
  generationDurationMs: z.number().optional()
})

export type StrategiesGeneratedEvent = z.infer<typeof StrategiesGeneratedEventSchema>

// Winner selected event
export const WinnerSelectedEventSchema = z.object({
  incidentId: z.string(),
  signature: z.string(),
  winningStrategy: z.object({
    strategyId: z.string(),
    patchCode: z.string(),
    fitnessScore: z.number(),
    status: z.enum(['SUCCESS', 'FAILED', 'TIMEOUT']),
    durationMs: z.number(),
    costIncurred: z.number()
  }),
  allResults: z.array(z.object({
    sandboxId: z.string(),
    strategyId: z.string(),
    status: z.enum(['SUCCESS', 'FAILED', 'TIMEOUT']),
    durationMs: z.number(),
    costIncurred: z.number(),
    fitnessScore: z.number(),
    errorMessage: z.string().optional(),
    completedAt: z.string()
  })),
  racingDurationMs: z.number(),
  selectedAt: z.string()
})

export type WinnerSelectedEvent = z.infer<typeof WinnerSelectedEventSchema>

// Antibody applied event
export const AntibodyAppliedEventSchema = z.object({
  incidentId: z.string(),
  signature: z.string(),
  antibodyId: z.string(),
  affectedWorkflowIds: z.array(z.string()),
  applicationDurationMs: z.number(),
  appliedAt: z.string(),
  totalCostSaved: z.number().optional(),
  antibodyDetails: z.object({
    confidenceScore: z.number(),
    timesApplied: z.number(),
    successRate: z.number(),
    strategyCode: z.string(),
    avgRecoveryTimeMs: z.number()
  }).optional()
})

export type AntibodyAppliedEvent = z.infer<typeof AntibodyAppliedEventSchema>

// Patch deployed event
export const PatchDeployedEventSchema = z.object({
  incidentId: z.string(),
  signature: z.string(),
  strategyId: z.string(),
  patchId: z.string(),
  affectedWorkflowIds: z.array(z.string()),
  deploymentDurationMs: z.number(),
  deployedAt: z.string(),
  patchDetails: z.object({
    type: z.string(),
    configuration: z.any(),
    source: z.string()
  })
})

export type PatchDeployedEvent = z.infer<typeof PatchDeployedEventSchema>

// Strategy generation requested event
export const StrategyGenerationRequestedEventSchema = BulkPauseCompletedEventSchema.extend({
  requestedAt: z.string(),
  fallbackReason: z.string().optional()
})

export type StrategyGenerationRequestedEvent = z.infer<typeof StrategyGenerationRequestedEventSchema>

// Generic event wrapper
export const SystemEventSchema = z.object({
  eventId: z.string(),
  eventType: EventTypeSchema,
  timestamp: z.string(),
  data: z.record(z.string(), z.any()),
  traceId: z.string().optional()
})

export type SystemEvent = z.infer<typeof SystemEventSchema>