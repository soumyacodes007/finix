import { z } from 'zod'

// Repair strategy types
export const StrategyTypeSchema = z.enum([
  'MODEL_SWAP',
  'TIMEOUT_ADJUSTMENT', 
  'RETRY_LOGIC',
  'FALLBACK_IMPLEMENTATION',
  'PARAMETER_TUNING'
])

export type StrategyType = z.infer<typeof StrategyTypeSchema>

export const GenerationMethodSchema = z.enum(['llm', 'template', 'antibody', 'immune_system_learned'])
export type GenerationMethod = z.infer<typeof GenerationMethodSchema>

// Repair strategy model
export const RepairStrategySchema = z.object({
  strategyId: z.string(),
  incidentId: z.string(),
  type: StrategyTypeSchema,
  description: z.string(),
  patchCode: z.string(), // JSON patch to apply
  generationMethod: GenerationMethodSchema,
  confidence: z.number(),
  estimatedCost: z.number().optional(),
  estimatedDuration: z.number().optional(),
  createdAt: z.string()
})

export type RepairStrategy = z.infer<typeof RepairStrategySchema>

// Strategy generation input
export const StrategyGenerationInputSchema = z.object({
  incidentId: z.string(),
  signature: z.string(),
  errorType: z.string(),
  errorDetails: z.string(),
  affectedStepCode: z.string().optional(),
  affectedWorkflowIds: z.array(z.string()),
  completedAt: z.string()
})

export type StrategyGenerationInput = z.infer<typeof StrategyGenerationInputSchema>

// Strategies generated event
export const StrategiesGeneratedEventSchema = z.object({
  incidentId: z.string(),
  signature: z.string(),
  strategies: z.array(RepairStrategySchema),
  generationMethod: GenerationMethodSchema,
  totalStrategies: z.number(),
  generatedAt: z.string(),
  llmModel: z.string().optional(),
  generationDurationMs: z.number().optional()
})

export type StrategiesGeneratedEvent = z.infer<typeof StrategiesGeneratedEventSchema>