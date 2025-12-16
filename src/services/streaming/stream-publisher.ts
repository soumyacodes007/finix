import { StreamPublisher } from '@motia/core'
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
  constructor(private streamPublisher: StreamPublisher) {}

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
    type: StrategyRacingEvent['strategyDetails']['type']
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
}