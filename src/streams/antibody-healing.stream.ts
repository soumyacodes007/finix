import { StreamConfig } from '@motiadev/core'
import { z } from 'zod'

/**
 * Real-time antibody healing stream
 * Provides live updates of antibody application for instant healing
 * Requirements: 9.4
 */
export const config: StreamConfig = {
  name: 'antibodyHealing',
  schema: z.object({
    incidentId: z.string(),
    antibodyId: z.string(),
    action: z.enum(['match_found', 'applying', 'applied', 'failed', 'confidence_updated']),
    timestamp: z.string(),
    antibodyDetails: z.object({
      signature: z.string(),
      confidenceScore: z.number(),
      timesApplied: z.number(),
      successRate: z.number(),
      avgRecoveryTimeMs: z.number(),
      strategyType: z.enum(['MODEL_SWAP', 'TIMEOUT_ADJUSTMENT', 'RETRY_LOGIC', 'FALLBACK_IMPLEMENTATION', 'PARAMETER_TUNING'])
    }),
    healingMetrics: z.object({
      instantHeal: z.boolean(),
      recoveryTimeMs: z.number().optional(),
      affectedWorkflowCount: z.number().optional(),
      costSaved: z.number().optional(),
      errorMessage: z.string().optional()
    }).optional()
  }),
  baseConfig: { 
    storageType: 'default'
  }
}

export interface AntibodyHealingEvent {
  incidentId: string
  antibodyId: string
  action: 'match_found' | 'applying' | 'applied' | 'failed' | 'confidence_updated'
  timestamp: string
  antibodyDetails: {
    signature: string
    confidenceScore: number
    timesApplied: number
    successRate: number
    avgRecoveryTimeMs: number
    strategyType: 'MODEL_SWAP' | 'TIMEOUT_ADJUSTMENT' | 'RETRY_LOGIC' | 'FALLBACK_IMPLEMENTATION' | 'PARAMETER_TUNING'
  }
  healingMetrics?: {
    instantHeal: boolean
    recoveryTimeMs?: number
    affectedWorkflowCount?: number
    costSaved?: number
    errorMessage?: string
  }
}