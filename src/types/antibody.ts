import { z } from 'zod'

// Antibody model
export const AntibodySchema = z.object({
  antibodyId: z.string(),
  incidentSignature: z.string(),
  strategyCode: z.string(),
  confidenceScore: z.number(),
  timesApplied: z.number(),
  successRate: z.number(),
  avgRecoveryTimeMs: z.number(),
  createdAt: z.string(),
  lastUsedAt: z.string()
})

export type Antibody = z.infer<typeof AntibodySchema>

// Antibody application input
export const AntibodyApplicationInputSchema = z.object({
  incidentId: z.string(),
  antibodyId: z.string(),
  affectedWorkflowIds: z.array(z.string())
})

export type AntibodyApplicationInput = z.infer<typeof AntibodyApplicationInputSchema>

// Antibody match result
export const AntibodyMatchSchema = z.object({
  found: z.boolean(),
  antibody: AntibodySchema.optional(),
  confidenceThreshold: z.number().default(0.80)
})

export type AntibodyMatch = z.infer<typeof AntibodyMatchSchema>