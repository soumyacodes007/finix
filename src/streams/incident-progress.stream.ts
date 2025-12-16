import { StreamConfig } from '@motia/core'
import { z } from 'zod'

/**
 * Real-time incident progress stream
 * Provides live updates of incident detection, strategy racing, and resolution progress
 * Requirements: 9.1, 9.3
 */
export const config: StreamConfig = {
  name: 'incidentProgress',
  schema: z.object({
    incidentId: z.string(),
    phase: z.enum([
      'detected',
      'paused', 
      'antibody_check',
      'antibody_applied',
      'strategy_generation',
      'sandbox_racing',
      'winner_selected',
      'patch_deployed',
      'resumed',
      'escalated'
    ]),
    timestamp: z.string(),
    details: z.object({
      affectedWorkflowCount: z.number().optional(),
      errorType: z.string().optional(),
      signature: z.string().optional(),
      antibodyId: z.string().optional(),
      strategiesGenerated: z.number().optional(),
      winningStrategyId: z.string().optional(),
      costSaved: z.number().optional(),
      resolutionTimeMs: z.number().optional()
    }).optional()
  }),
  baseConfig: { 
    storageType: 'default',
    retentionHours: 24 // Keep 24 hours of incident progress
  }
}

export interface IncidentProgressEvent {
  incidentId: string
  phase: 'detected' | 'paused' | 'antibody_check' | 'antibody_applied' | 
         'strategy_generation' | 'sandbox_racing' | 'winner_selected' | 
         'patch_deployed' | 'resumed' | 'escalated'
  timestamp: string
  details?: {
    affectedWorkflowCount?: number
    errorType?: string
    signature?: string
    antibodyId?: string
    strategiesGenerated?: number
    winningStrategyId?: string
    costSaved?: number
    resolutionTimeMs?: number
  }
}