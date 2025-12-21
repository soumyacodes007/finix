import { StreamConfig } from '@motiadev/core'
import { z } from 'zod'

/**
 * Real-time strategy racing stream
 * Provides live updates of sandbox testing with strategy status, duration, cost, and fitness scores
 * Requirements: 9.2, 9.4
 */
export const config: StreamConfig = {
  name: 'strategyRacing',
  schema: z.object({
    incidentId: z.string(),
    strategyId: z.string(),
    sandboxId: z.string(),
    status: z.enum(['started', 'running', 'completed', 'failed', 'timeout']),
    timestamp: z.string(),
    metrics: z.object({
      durationMs: z.number(),
      costIncurred: z.number(),
      fitnessScore: z.number().optional(),
      successRate: z.number().optional(), // For antibody applications
      errorMessage: z.string().optional()
    }).optional(),
    strategyDetails: z.object({
      type: z.enum(['MODEL_SWAP', 'TIMEOUT_ADJUSTMENT', 'RETRY_LOGIC', 'FALLBACK_IMPLEMENTATION', 'PARAMETER_TUNING']),
      description: z.string(),
      isWinner: z.boolean().optional()
    }).optional()
  }),
  baseConfig: {
    storageType: 'default'
  }
}

export interface StrategyRacingEvent {
  incidentId: string
  strategyId: string
  sandboxId: string
  status: 'started' | 'running' | 'completed' | 'failed' | 'timeout'
  timestamp: string
  metrics?: {
    durationMs: number
    costIncurred: number
    fitnessScore?: number
    successRate?: number
    errorMessage?: string
  }
  strategyDetails?: {
    type: 'MODEL_SWAP' | 'TIMEOUT_ADJUSTMENT' | 'RETRY_LOGIC' | 'FALLBACK_IMPLEMENTATION' | 'PARAMETER_TUNING'
    description: string
    isWinner?: boolean
  }
}