// StreamPublisher is provided by the Motia context
import { IncidentProgressEvent } from '../../streams/incident-progress.stream'
import { StrategyRacingEvent } from '../../streams/strategy-racing.stream'
import { AntibodyHealingEvent } from '../../streams/antibody-healing.stream'
import { CostMetricsEvent } from '../../streams/cost-metrics.stream'

/**
 * Stream publisher service for real-time updates
 * Centralizes stream publishing across all incident commander components
 * Requirements: 9.1, 9.2, 9.4, 9.5
 */
export class IncidentStreamPublisher {
  constructor(private streamPublisher: any) {}

  /**
   * Publish incident progress update
   */
  async publishIncidentProgress(event: IncidentProgressEvent): Promise<void> {
    await this.streamPublisher.publish('incidentProgress', {
      ...event,
      timestamp: event.timestamp || new Date().toISOString()
    })
  }

  /**
   * Publish strategy racing update
   */
  async publishStrategyRacing(event: StrategyRacingEvent): Promise<void> {
    await this.streamPublisher.publish('strategyRacing', {
      ...event,
      timestamp: event.timestamp || new Date().toISOString()
    })
  }

  /**
   * Publish antibody healing update
   */
  async publishAntibodyHealing(event: AntibodyHealingEvent): Promise<void> {
    await this.streamPublisher.publish('antibodyHealing', {
      ...event,
      timestamp: event.timestamp || new Date().toISOString()
    })
  }

  /**
   * Publish cost metrics update
   */
  async publishCostMetrics(event: CostMetricsEvent): Promise<void> {
    await this.streamPublisher.publish('costMetrics', {
      ...event,
      timestamp: event.timestamp || new Date().toISOString()
    })
  }

  /**
   * Publish complete incident timeline from detection through resolution
   * Requirements: 9.3
   */
  async publishIncidentTimeline(incidentId: string, phases: Array<{
    phase: IncidentProgressEvent['phase']
    timestamp: string
    details?: IncidentProgressEvent['details']
  }>): Promise<void> {
    for (const phaseData of phases) {
      await this.publishIncidentProgress({
        incidentId,
        phase: phaseData.phase,
        timestamp: phaseData.timestamp,
        details: phaseData.details
      })
    }
  }

  /**
   * Publish live strategy racing results with fitness scores
   * Requirements: 9.2
   */
  async publishStrategyResults(incidentId: string, results: Array<{
    strategyId: string
    sandboxId: string
    type: 'MODEL_SWAP' | 'TIMEOUT_ADJUSTMENT' | 'RETRY_LOGIC' | 'FALLBACK_IMPLEMENTATION' | 'PARAMETER_TUNING'
    description: string
    status: StrategyRacingEvent['status']
    durationMs: number
    costIncurred: number
    fitnessScore?: number
    errorMessage?: string
    isWinner?: boolean
  }>): Promise<void> {
    for (const result of results) {
      await this.publishStrategyRacing({
        incidentId,
        strategyId: result.strategyId,
        sandboxId: result.sandboxId,
        status: result.status,
        timestamp: new Date().toISOString(),
        metrics: {
          durationMs: result.durationMs,
          costIncurred: result.costIncurred,
          fitnessScore: result.fitnessScore,
          errorMessage: result.errorMessage
        },
        strategyDetails: {
          type: result.type,
          description: result.description,
          isWinner: result.isWinner
        }
      })
    }
  }

  /**
   * Publish instant antibody healing process
   * Requirements: 9.4
   */
  async publishInstantHealing(
    incidentId: string,
    antibodyId: string,
    antibodyDetails: AntibodyHealingEvent['antibodyDetails'],
    recoveryTimeMs: number,
    affectedWorkflowCount: number,
    costSaved: number
  ): Promise<void> {
    // Match found
    await this.publishAntibodyHealing({
      incidentId,
      antibodyId,
      action: 'match_found',
      timestamp: new Date().toISOString(),
      antibodyDetails,
      healingMetrics: {
        instantHeal: true,
        affectedWorkflowCount
      }
    })

    // Applying
    await this.publishAntibodyHealing({
      incidentId,
      antibodyId,
      action: 'applying',
      timestamp: new Date().toISOString(),
      antibodyDetails
    })

    // Applied successfully
    await this.publishAntibodyHealing({
      incidentId,
      antibodyId,
      action: 'applied',
      timestamp: new Date().toISOString(),
      antibodyDetails,
      healingMetrics: {
        instantHeal: true,
        recoveryTimeMs,
        affectedWorkflowCount,
        costSaved
      }
    })
  }

  /**
   * Publish simple cost update (for testing)
   */
  async publishSimpleCostUpdate(update: {
    incidentId: string
    costSaved: number
    costPrevented: number
    updateType: string
    workflowId: string
    timestamp: string
  }): Promise<void> {
    // Convert simple update to full CostMetricsEvent format
    const costMetricsEvent: CostMetricsEvent = {
      timestamp: update.timestamp,
      metrics: {
        costSaved: {
          total: update.costSaved,
          recent: update.costSaved,
          byWorkflowType: {},
          byErrorType: {},
          trend: 'stable' as const,
          lastIncident: {
            incidentId: update.incidentId,
            amount: update.costSaved,
            timestamp: update.timestamp
          }
        },
        costPrevented: {
          total: update.costPrevented,
          recent: update.costPrevented,
          byWorkflowType: {},
          byBudgetType: {},
          trend: 'stable' as const,
          lastPrevention: {
            workflowId: update.workflowId,
            amount: update.costPrevented,
            timestamp: update.timestamp
          }
        },
        totalSavings: update.costSaved + update.costPrevented,
        savingsBreakdown: {
          reactive: update.costSaved,
          proactive: update.costPrevented,
          reactivePercentage: 50,
          proactivePercentage: 50
        },
        roi: 1.0,
        efficiency: {
          score: 0.8,
          trend: 'stable' as const,
          factors: []
        },
        recentActivity: []
      },
      updateTrigger: 'manual_refresh' as const
    }
    
    await this.publishCostMetrics(costMetricsEvent)
  }
}