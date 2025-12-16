import type { BudgetTracker } from '../../types/budget.js'
import type { Incident } from '../../types/incident.js'

/**
 * Cost Tracking Service
 * Handles comprehensive cost tracking for both reactive and proactive savings
 * Implements Requirements 8.1, 8.2, 8.3, 8.4, 8.5
 */

export interface CostMetrics {
  // Reactive savings (from incident resolution)
  costSaved: {
    total: number
    byIncident: Record<string, number>
    byWorkflowType: Record<string, number>
    byErrorType: Record<string, number>
    lastUpdated: string
  }
  
  // Proactive savings (from budget enforcement)
  costPrevented: {
    total: number
    byWorkflow: Record<string, number>
    byWorkflowType: Record<string, number>
    byBudgetType: Record<string, number>
    lastUpdated: string
  }
  
  // Combined metrics
  totalSavings: number
  savingsBreakdown: {
    reactive: number
    proactive: number
    reactivePercentage: number
    proactivePercentage: number
  }
  
  // Performance metrics
  averageCostPerIncident: number
  averagePreventionPerWorkflow: number
  roi: number // Return on investment of the system
}

export interface IncidentCostCalculation {
  incidentId: string
  signature: string
  costSaved: number
  calculationMethod: 'workflow_pause' | 'early_termination' | 'resource_optimization'
  affectedWorkflows: number
  estimatedContinuedCost: number
  actualResolutionCost: number
  netSavings: number
  calculatedAt: string
}

export interface BudgetPreventionRecord {
  workflowId: string
  preventedCost: number
  budgetType: 'workflow' | 'workflow-type' | 'tenant'
  estimatedCost: number
  remainingBudget: number
  preventedAt: string
  modelType?: string
  stepName?: string
}

export class CostTracker {
  private state: any
  private logger: any

  constructor(state: any, logger: any) {
    this.state = state
    this.logger = logger
  }

  /**
   * Calculates and records cost saved from incident resolution
   * Implements Requirement 8.1: Calculate and display cost saved from pausing failed workflows
   */
  async calculateIncidentCostSaved(
    incident: Incident,
    resolutionDurationMs: number,
    affectedWorkflows: string[]
  ): Promise<IncidentCostCalculation> {
    try {
      this.logger.info('Calculating cost saved from incident resolution', {
        incidentId: incident.incidentId,
        signature: incident.signature,
        affectedWorkflows: affectedWorkflows.length,
        resolutionDurationMs
      })

      // Calculate estimated cost if workflows had continued failing
      const estimatedContinuedCost = await this.estimateContinuedFailureCost(
        incident,
        affectedWorkflows,
        resolutionDurationMs
      )

      // Calculate actual cost of resolution (strategy generation, sandbox racing, deployment)
      const actualResolutionCost = await this.calculateResolutionCost(
        incident,
        resolutionDurationMs
      )

      // Net savings = what would have been wasted - what we spent to fix it
      const netSavings = estimatedContinuedCost - actualResolutionCost
      const costSaved = Math.max(0, netSavings) // Ensure non-negative

      const calculation: IncidentCostCalculation = {
        incidentId: incident.incidentId,
        signature: incident.signature,
        costSaved,
        calculationMethod: 'workflow_pause',
        affectedWorkflows: affectedWorkflows.length,
        estimatedContinuedCost,
        actualResolutionCost,
        netSavings,
        calculatedAt: new Date().toISOString()
      }

      // Store the calculation
      await this.state.set('cost-calculations', incident.incidentId, calculation)

      // Update cumulative metrics
      await this.updateReactiveCostMetrics(calculation)

      this.logger.info('Incident cost calculation completed', {
        incidentId: incident.incidentId,
        costSaved,
        estimatedContinuedCost,
        actualResolutionCost,
        netSavings
      })

      return calculation

    } catch (error) {
      this.logger.error('Failed to calculate incident cost saved', {
        incidentId: incident.incidentId,
        error: error instanceof Error ? error.message : 'Unknown error'
      })
      throw error
    }
  }

  /**
   * Records cost prevented from budget enforcement
   * Implements Requirement 8.2: Calculate and display cost prevented from stopping runaway processes
   */
  async recordBudgetPrevention(
    workflowId: string,
    preventedCost: number,
    budgetType: 'workflow' | 'workflow-type' | 'tenant',
    estimatedCost: number,
    remainingBudget: number,
    additionalContext?: {
      modelType?: string
      stepName?: string
      workflowType?: string
    }
  ): Promise<BudgetPreventionRecord> {
    try {
      const record: BudgetPreventionRecord = {
        workflowId,
        preventedCost,
        budgetType,
        estimatedCost,
        remainingBudget,
        preventedAt: new Date().toISOString(),
        modelType: additionalContext?.modelType,
        stepName: additionalContext?.stepName
      }

      // Store the prevention record
      const recordId = `prevention-${workflowId}-${Date.now()}`
      await this.state.set('budget-preventions', recordId, record)

      // Update cumulative metrics
      await this.updateProactiveCostMetrics(record, additionalContext?.workflowType)

      this.logger.info('Budget prevention recorded', {
        workflowId,
        preventedCost,
        budgetType,
        estimatedCost,
        remainingBudget
      })

      return record

    } catch (error) {
      this.logger.error('Failed to record budget prevention', {
        workflowId,
        preventedCost,
        error: error instanceof Error ? error.message : 'Unknown error'
      })
      throw error
    }
  }

  /**
   * Gets current comprehensive cost metrics
   * Implements Requirement 8.3: Track both individual incident savings and cumulative system savings
   */
  async getCostMetrics(): Promise<CostMetrics> {
    try {
      // Get reactive cost metrics
      const reactiveCosts = await this.state.get('cost-metrics', 'reactive') || {
        total: 0,
        byIncident: {},
        byWorkflowType: {},
        byErrorType: {},
        lastUpdated: new Date().toISOString()
      }

      // Get proactive cost metrics
      const proactiveCosts = await this.state.get('cost-metrics', 'proactive') || {
        total: 0,
        byWorkflow: {},
        byWorkflowType: {},
        byBudgetType: {},
        lastUpdated: new Date().toISOString()
      }

      // Calculate combined metrics
      const totalSavings = reactiveCosts.total + proactiveCosts.total
      const reactivePercentage = totalSavings > 0 ? (reactiveCosts.total / totalSavings) * 100 : 0
      const proactivePercentage = totalSavings > 0 ? (proactiveCosts.total / totalSavings) * 100 : 0

      // Calculate performance metrics
      const performanceMetrics = await this.calculatePerformanceMetrics(
        reactiveCosts,
        proactiveCosts
      )

      const metrics: CostMetrics = {
        costSaved: reactiveCosts,
        costPrevented: proactiveCosts,
        totalSavings,
        savingsBreakdown: {
          reactive: reactiveCosts.total,
          proactive: proactiveCosts.total,
          reactivePercentage,
          proactivePercentage
        },
        averageCostPerIncident: performanceMetrics.averageCostPerIncident,
        averagePreventionPerWorkflow: performanceMetrics.averagePreventionPerWorkflow,
        roi: performanceMetrics.roi
      }

      return metrics

    } catch (error) {
      this.logger.error('Failed to get cost metrics', {
        error: error instanceof Error ? error.message : 'Unknown error'
      })
      
      // Return empty metrics on error
      return this.getEmptyCostMetrics()
    }
  }

  /**
   * Updates cost estimates when workflows resume with new strategies
   * Implements Requirement 8.5: Update cost estimates based on new configuration parameters
   */
  async updateCostEstimatesForResumedWorkflows(
    workflowIds: string[],
    newStrategyType: string,
    configurationChanges: any
  ): Promise<{
    updatedWorkflows: number
    estimatedSavings: number
    newCostProjections: Record<string, number>
  }> {
    try {
      this.logger.info('Updating cost estimates for resumed workflows', {
        workflowCount: workflowIds.length,
        strategyType: newStrategyType
      })

      const newCostProjections: Record<string, number> = {}
      let totalEstimatedSavings = 0
      let updatedWorkflows = 0

      for (const workflowId of workflowIds) {
        try {
          // Get previous cost estimates
          const previousEstimate = await this.getPreviousWorkflowCostEstimate(workflowId)
          
          // Calculate new cost estimate based on strategy changes
          const newEstimate = await this.calculateNewCostEstimate(
            workflowId,
            newStrategyType,
            configurationChanges,
            previousEstimate
          )

          newCostProjections[workflowId] = newEstimate

          // Calculate potential savings from optimization
          if (previousEstimate > 0) {
            const savings = Math.max(0, previousEstimate - newEstimate)
            totalEstimatedSavings += savings
          }

          // Store updated estimate
          await this.state.set('workflow-cost-estimates', workflowId, {
            workflowId,
            estimatedCost: newEstimate,
            strategyType: newStrategyType,
            configurationChanges,
            updatedAt: new Date().toISOString(),
            previousEstimate
          })

          updatedWorkflows++

        } catch (workflowError) {
          this.logger.warn('Failed to update cost estimate for workflow', {
            workflowId,
            error: workflowError instanceof Error ? workflowError.message : 'Unknown error'
          })
        }
      }

      this.logger.info('Cost estimate updates completed', {
        updatedWorkflows,
        totalEstimatedSavings,
        averageSavingsPerWorkflow: updatedWorkflows > 0 ? totalEstimatedSavings / updatedWorkflows : 0
      })

      return {
        updatedWorkflows,
        estimatedSavings: totalEstimatedSavings,
        newCostProjections
      }

    } catch (error) {
      this.logger.error('Failed to update cost estimates for resumed workflows', {
        workflowCount: workflowIds.length,
        error: error instanceof Error ? error.message : 'Unknown error'
      })
      throw error
    }
  }

  /**
   * Gets cost savings report for a specific time period
   */
  async getCostSavingsReport(
    startDate: Date,
    endDate: Date
  ): Promise<{
    period: { start: string; end: string }
    reactive: { total: number; incidents: number; averagePerIncident: number }
    proactive: { total: number; preventions: number; averagePerPrevention: number }
    breakdown: {
      byWorkflowType: Record<string, { reactive: number; proactive: number }>
      byErrorType: Record<string, number>
      byBudgetType: Record<string, number>
    }
    trends: {
      dailySavings: Array<{ date: string; reactive: number; proactive: number }>
    }
  }> {
    try {
      // This would be implemented with proper time-series queries in a real system
      // For now, we'll return a simplified report structure
      
      const metrics = await this.getCostMetrics()
      
      return {
        period: {
          start: startDate.toISOString(),
          end: endDate.toISOString()
        },
        reactive: {
          total: metrics.costSaved.total,
          incidents: Object.keys(metrics.costSaved.byIncident).length,
          averagePerIncident: metrics.averageCostPerIncident
        },
        proactive: {
          total: metrics.costPrevented.total,
          preventions: Object.keys(metrics.costPrevented.byWorkflow).length,
          averagePerPrevention: metrics.averagePreventionPerWorkflow
        },
        breakdown: {
          byWorkflowType: this.combineWorkflowTypeMetrics(
            metrics.costSaved.byWorkflowType,
            metrics.costPrevented.byWorkflowType
          ),
          byErrorType: metrics.costSaved.byErrorType,
          byBudgetType: metrics.costPrevented.byBudgetType
        },
        trends: {
          dailySavings: [] // Would be populated with actual time-series data
        }
      }

    } catch (error) {
      this.logger.error('Failed to generate cost savings report', {
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
        error: error instanceof Error ? error.message : 'Unknown error'
      })
      throw error
    }
  }

  /**
   * Private helper methods
   */

  private async estimateContinuedFailureCost(
    incident: Incident,
    affectedWorkflows: string[],
    resolutionDurationMs: number
  ): Promise<number> {
    // Estimate what would have been spent if workflows continued failing
    const avgCostPerFailedWorkflowPerMinute = 0.50 // $0.50 per minute per workflow
    const resolutionMinutes = resolutionDurationMs / (1000 * 60)
    
    // Factor in error type - some errors are more expensive
    const errorCostMultiplier = this.getErrorCostMultiplier(incident.errorType)
    
    return affectedWorkflows.length * avgCostPerFailedWorkflowPerMinute * resolutionMinutes * errorCostMultiplier
  }

  private async calculateResolutionCost(
    incident: Incident,
    resolutionDurationMs: number
  ): Promise<number> {
    // Base cost for system operation
    const baseCost = 0.10 // $0.10 base cost
    
    // Strategy generation cost (if not antibody)
    const strategyGenerationCost = incident.resolutionMethod === 'antibody' ? 0 : 2.00
    
    // Sandbox racing cost (if not antibody)
    const sandboxRacingCost = incident.resolutionMethod === 'antibody' ? 0 : 1.50
    
    // Deployment cost
    const deploymentCost = 0.25
    
    // Duration-based cost
    const durationCost = (resolutionDurationMs / (1000 * 60)) * 0.05 // $0.05 per minute
    
    return baseCost + strategyGenerationCost + sandboxRacingCost + deploymentCost + durationCost
  }

  private getErrorCostMultiplier(errorType: string): number {
    const multipliers = {
      'RATE_LIMIT_ERROR': 1.5, // More expensive due to API costs
      'TIMEOUT_ERROR': 1.2,    // Moderate cost increase
      'BUDGET_EXCEEDED': 2.0   // Most expensive - runaway costs
    }
    
    return multipliers[errorType as keyof typeof multipliers] || 1.0
  }

  private async updateReactiveCostMetrics(calculation: IncidentCostCalculation): Promise<void> {
    const current = await this.state.get('cost-metrics', 'reactive') || {
      total: 0,
      byIncident: {},
      byWorkflowType: {},
      byErrorType: {},
      lastUpdated: new Date().toISOString()
    }

    current.total += calculation.costSaved
    current.byIncident[calculation.incidentId] = calculation.costSaved
    current.lastUpdated = new Date().toISOString()

    // Would need incident details to update byWorkflowType and byErrorType
    // This would be passed in from the calling context in a real implementation

    await this.state.set('cost-metrics', 'reactive', current)
  }

  private async updateProactiveCostMetrics(
    record: BudgetPreventionRecord,
    workflowType?: string
  ): Promise<void> {
    const current = await this.state.get('cost-metrics', 'proactive') || {
      total: 0,
      byWorkflow: {},
      byWorkflowType: {},
      byBudgetType: {},
      lastUpdated: new Date().toISOString()
    }

    current.total += record.preventedCost
    current.byWorkflow[record.workflowId] = (current.byWorkflow[record.workflowId] || 0) + record.preventedCost
    current.byBudgetType[record.budgetType] = (current.byBudgetType[record.budgetType] || 0) + record.preventedCost
    
    if (workflowType) {
      current.byWorkflowType[workflowType] = (current.byWorkflowType[workflowType] || 0) + record.preventedCost
    }
    
    current.lastUpdated = new Date().toISOString()

    await this.state.set('cost-metrics', 'proactive', current)
  }

  private async calculatePerformanceMetrics(
    reactiveCosts: any,
    proactiveCosts: any
  ): Promise<{
    averageCostPerIncident: number
    averagePreventionPerWorkflow: number
    roi: number
  }> {
    const incidentCount = Object.keys(reactiveCosts.byIncident).length
    const workflowCount = Object.keys(proactiveCosts.byWorkflow).length
    
    const averageCostPerIncident = incidentCount > 0 ? reactiveCosts.total / incidentCount : 0
    const averagePreventionPerWorkflow = workflowCount > 0 ? proactiveCosts.total / workflowCount : 0
    
    // Simple ROI calculation - savings vs system operational cost
    const systemOperationalCost = 100 // Estimated $100/day operational cost
    const totalSavings = reactiveCosts.total + proactiveCosts.total
    const roi = systemOperationalCost > 0 ? (totalSavings / systemOperationalCost) * 100 : 0
    
    return {
      averageCostPerIncident,
      averagePreventionPerWorkflow,
      roi
    }
  }

  private async getPreviousWorkflowCostEstimate(workflowId: string): Promise<number> {
    const estimate = await this.state.get('workflow-cost-estimates', workflowId)
    return estimate?.estimatedCost || 0
  }

  private async calculateNewCostEstimate(
    workflowId: string,
    strategyType: string,
    configurationChanges: any,
    previousEstimate: number
  ): Promise<number> {
    // Simplified cost estimation based on strategy type
    const strategyEfficiencyMultipliers = {
      'MODEL_SWAP': 0.8,           // 20% cost reduction from better model
      'TIMEOUT_ADJUSTMENT': 0.9,   // 10% cost reduction from optimized timeouts
      'RETRY_LOGIC': 0.85,         // 15% cost reduction from better retry strategy
      'FALLBACK_IMPLEMENTATION': 0.75, // 25% cost reduction from fallbacks
      'PARAMETER_TUNING': 0.9      // 10% cost reduction from parameter optimization
    }
    
    const multiplier = strategyEfficiencyMultipliers[strategyType as keyof typeof strategyEfficiencyMultipliers] || 1.0
    
    // Apply efficiency improvement to previous estimate
    return previousEstimate * multiplier
  }

  private combineWorkflowTypeMetrics(
    reactive: Record<string, number>,
    proactive: Record<string, number>
  ): Record<string, { reactive: number; proactive: number }> {
    const combined: Record<string, { reactive: number; proactive: number }> = {}
    
    // Combine all workflow types from both reactive and proactive
    const allWorkflowTypes = new Set([...Object.keys(reactive), ...Object.keys(proactive)])
    
    for (const workflowType of allWorkflowTypes) {
      combined[workflowType] = {
        reactive: reactive[workflowType] || 0,
        proactive: proactive[workflowType] || 0
      }
    }
    
    return combined
  }

  private getEmptyCostMetrics(): CostMetrics {
    const now = new Date().toISOString()
    
    return {
      costSaved: {
        total: 0,
        byIncident: {},
        byWorkflowType: {},
        byErrorType: {},
        lastUpdated: now
      },
      costPrevented: {
        total: 0,
        byWorkflow: {},
        byWorkflowType: {},
        byBudgetType: {},
        lastUpdated: now
      },
      totalSavings: 0,
      savingsBreakdown: {
        reactive: 0,
        proactive: 0,
        reactivePercentage: 0,
        proactivePercentage: 0
      },
      averageCostPerIncident: 0,
      averagePreventionPerWorkflow: 0,
      roi: 0
    }
  }
}