import { z } from 'zod'

// Core incident types
export const ErrorTypeSchema = z.enum(['RATE_LIMIT_ERROR', 'TIMEOUT_ERROR', 'BUDGET_EXCEEDED'])
export type ErrorType = z.infer<typeof ErrorTypeSchema>

export const IncidentStatusSchema = z.enum(['DETECTED', 'RACING', 'RESOLVED', 'ESCALATED'])
export type IncidentStatus = z.infer<typeof IncidentStatusSchema>

export const ResolutionMethodSchema = z.enum(['antibody', 'race_winner', 'manual', 'budget_increase'])
export type ResolutionMethod = z.infer<typeof ResolutionMethodSchema>

// Incident model
export const IncidentSchema = z.object({
  incidentId: z.string(),
  signature: z.string(), // SHA256 hash
  errorType: ErrorTypeSchema,
  affectedWorkflowType: z.string(),
  affectedWorkflowIds: z.array(z.string()),
  status: IncidentStatusSchema,
  detectedAt: z.string(),
  resolvedAt: z.string().optional(),
  resolutionMethod: ResolutionMethodSchema.optional(),
  costSaved: z.number(),
  costPrevented: z.number(),
  strategiesTested: z.number(),
  winningStrategyId: z.string().optional()
})

export type Incident = z.infer<typeof IncidentSchema>

// Incident detection input
export const IncidentDetectionInputSchema = z.object({
  incidentId: z.string(),
  signature: z.string(),
  affectedWorkflowIds: z.array(z.string()),
  errorType: ErrorTypeSchema,
  errorDetails: z.string(),
  affectedStepCode: z.string().optional()
})

export type IncidentDetectionInput = z.infer<typeof IncidentDetectionInputSchema>