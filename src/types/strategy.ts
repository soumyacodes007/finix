import { z } from 'zod'

// Strategy types
export const StrategyTypeSchema = z.enum(['MODEL_SWAP', 'TIMEOUT_ADJUSTMENT', 'RETRY_LOGIC', 'FALLBACK_IMPLEMENTATION', 'PARAMETER_TUNING'])
export type StrategyType = z.infer<typeof StrategyTypeSchema>

export const GenerationMethodSchema = z.enum(['llm', 'template', 'antibody'])
export type GenerationMethod = z.infer<typeof GenerationMethodSchema>

// Repair Strategy model
export const RepairStrategySchema = z.object({
  strategyId: z.string(),
  incidentId: z.string(),
  type: StrategyTypeSchema,
  description: z.string(),
  patchCode: z.string(), // JSON patch to apply
  generationMethod: GenerationMethodSchema,
  confidence: z.number()
})

export type RepairStrategy = z.infer<typeof RepairStrategySchema>

// Sandbox result status
export const SandboxStatusSchema = z.enum(['SUCCESS', 'FAILED', 'TIMEOUT'])
export type SandboxStatus = z.infer<typeof SandboxStatusSchema>

// Sandbox Result model
export const SandboxResultSchema = z.object({
  sandboxId: z.string(),
  strategyId: z.string(),
  status: SandboxStatusSchema,
  durationMs: z.number(),
  costIncurred: z.number(),
  fitnessScore: z.number(),
  errorMessage: z.string().optional(),
  completedAt: z.string()
})

export type SandboxResult = z.infer<typeof SandboxResultSchema>

// Strategy generation input
export const StrategyGenerationInputSchema = z.object({
  incidentId: z.string(),
  errorDetails: z.string(),
  affectedStepCode: z.string(),
  errorType: z.string()
})

export type StrategyGenerationInput = z.infer<typeof StrategyGenerationInputSchema>

// Strategies generated event
export const StrategiesGeneratedSchema = z.object({
  incidentId: z.string(),
  strategies: z.array(RepairStrategySchema)
})

export type StrategiesGenerated = z.infer<typeof StrategiesGeneratedSchema>