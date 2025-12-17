import type { StreamConfig } from 'motia'
import { z } from 'zod'

const costMetricsSchema = z.object({
    timestamp: z.string(),
    metrics: z.object({
      // Separate counters for Cost Saved (reactive) and Cost Prevented (proactive)
      costSaved: z.object({
        total: z.number(),
        recent: z.number(), // Last 24 hours
        byWorkflowType: z.record(z.string(), z.number()),
        byErrorType: z.record(z.string(), z.number()),
        trend: z.enum(['increasing', 'decreasing', 'stable']),
        lastIncident: z.object({
          incidentId: z.string(),
          amount: z.number(),
          timestamp: z.string()
        }).optional()
      }),
      costPrevented: z.object({
        total: z.number(),
        recent: z.number(), // Last 24 hours
        byWorkflowType: z.record(z.string(), z.number()),
        byBudgetType: z.record(z.string(), z.number()),
        trend: z.enum(['increasing', 'decreasing', 'stable']),
        lastPrevention: z.object({
          workflowId: z.string(),
          amount: z.number(),
          timestamp: z.string()
        }).optional()
      }),
      // Combined metrics
      totalSavings: z.number(),
      savingsBreakdown: z.object({
        reactive: z.number(),
        proactive: z.number(),
        reactivePercentage: z.number(),
        proactivePercentage: z.number()
      }),
      // Performance indicators
      roi: z.number(),
      efficiency: z.object({
        score: z.number(),
        trend: z.enum(['improving', 'declining', 'stable']),
        factors: z.array(z.string())
      }),
      // Real-time updates
      recentActivity: z.array(z.object({
        type: z.enum(['cost_saved', 'cost_prevented']),
        amount: z.number(),
        source: z.string(), // incident ID or workflow ID
        timestamp: z.string(),
        details: z.string()
      }))
    }),
    updateTrigger: z.enum(['incident_resolved', 'budget_prevented', 'periodic_update', 'manual_refresh'])
  })

export type CostMetricsEvent = z.infer<typeof costMetricsSchema>

export const config: StreamConfig = {
  name: 'costMetrics',
  schema: costMetricsSchema,
  baseConfig: {
    storageType: 'default'
  }
}

/**
 * Cost Metrics Stream Handler
 * Publishes real-time cost metrics updates to connected clients
 */
export const handler = async ({ data, logger, streams }: any) => {
  try {
    logger.info('Publishing cost metrics update', {
      updateTrigger: data.updateTrigger,
      totalSavings: data.metrics.totalSavings,
      costSaved: data.metrics.costSaved.total,
      costPrevented: data.metrics.costPrevented.total
    })

    // Publish to the cost metrics stream
    await streams.publish('costMetrics', {
      timestamp: data.timestamp,
      metrics: data.metrics,
      updateTrigger: data.updateTrigger
    })

    logger.info('Cost metrics stream update published successfully', {
      timestamp: data.timestamp,
      updateTrigger: data.updateTrigger
    })

  } catch (error) {
    logger.error('Failed to publish cost metrics stream update', {
      error: error instanceof Error ? error.message : 'Unknown error',
      updateTrigger: data.updateTrigger
    })
  }
}