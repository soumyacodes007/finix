import { CostTracker, type CostMetrics } from './cost-tracker.js'

/**
 * Cost Display Service
 * Formats cost metrics for UI display with separate counters and real-time updates
 * Implements Requirements 8.4, 8.5
 */

export interface DisplayMetrics {
  // Main counters (Requirement 8.4)
  costSaved: {
    display: string        // "$1,234.56"
    value: number         // 1234.56
    label: string         // "Cost Saved (Reactive)"
    trend: 'up' | 'down' | 'stable'
    trendPercentage: number
    recentActivity: string // "Last incident: $45.67 (2 min ago)"
  }
  
  costPrevented: {
    display: string        // "$2,345.67"
    value: number         // 2345.67
    label: string         // "Cost Prevented (Proactive)"
    trend: 'up' | 'down' | 'stable'
    trendPercentage: number
    recentActivity: string // "Last prevention: $12.34 (5 min ago)"
  }
  
  // Combined display
  totalSavings: {
    display: string        // "$3,580.23"
    value: number         // 3580.23
    label: string         // "Total Savings"
    breakdown: {
      reactive: { percentage: number; display: string }
      proactive: { percentage: number; display: string }
    }
  }
  
  // Performance indicators
  roi: {
    display: string        // "358%"
    value: number         // 3.58
    label: string         // "Return on Investment"
    status: 'excellent' | 'good' | 'fair' | 'poor'
  }
  
  efficiency: {
    score: number         // 0-100
    display: string       // "85/100"
    label: string         // "System Efficiency"
    status: 'excellent' | 'good' | 'fair' | 'poor'
    factors: string[]     // ["High prevention rate", "Fast resolution"]
  }
  
  // Detailed breakdowns
  breakdowns: {
    byWorkflowType: Array<{
      type: string
      costSaved: number
      costPrevented: number
      total: number
      percentage: number
    }>
    byErrorType: Array<{
      type: string
      amount: number
      percentage: number
      incidents: number
    }>
    byBudgetType: Array<{
      type: string
      amount: number
      percentage: number
      preventions: number
    }>
  }
  
  // Time-based data
  trends: {
    daily: Array<{
      date: string
      costSaved: number
      costPrevented: number
      total: number
    }>
    hourly: Array<{
      hour: string
      costSaved: number
      costPrevented: number
      incidents: number
      preventions: number
    }>
  }
  
  // Real-time activity feed
  recentActivity: Array<{
    id: string
    type: 'incident_resolved' | 'budget_prevented' | 'antibody_applied'
    amount: number
    amountDisplay: string
    description: string
    timestamp: string
    timeAgo: string
    icon: string
    color: string
  }>
  
  // Metadata
  lastUpdated: string
  updateFrequency: string
  dataFreshness: 'live' | 'recent' | 'stale'
}

export class CostDisplayService {
  private costTracker: CostTracker
  private logger: any
  private state: any

  constructor(state: any, logger: any) {
    this.state = state
    this.logger = logger
    this.costTracker = new CostTracker(state, logger)
  }

  /**
   * Gets formatted cost metrics for UI display
   * Implements Requirement 8.4: Show separate counters for "Cost Saved" and "Cost Prevented"
   */
  async getDisplayMetrics(): Promise<DisplayMetrics> {
    try {
      const rawMetrics = await this.costTracker.getCostMetrics()
      const recentActivity = await this.getRecentActivity()
      const trends = await this.calculateTrends(rawMetrics)
      
      return {
        costSaved: this.formatCostSavedDisplay(rawMetrics, recentActivity),
        costPrevented: this.formatCostPreventedDisplay(rawMetrics, recentActivity),
        totalSavings: this.formatTotalSavingsDisplay(rawMetrics),
        roi: this.formatROIDisplay(rawMetrics),
        efficiency: this.formatEfficiencyDisplay(rawMetrics),
        breakdowns: this.formatBreakdowns(rawMetrics),
        trends,
        recentActivity: this.formatRecentActivity(recentActivity),
        lastUpdated: new Date().toISOString(),
        updateFrequency: 'real-time',
        dataFreshness: this.determineDataFreshness(rawMetrics)
      }

    } catch (error) {
      this.logger.error('Failed to get display metrics', {
        error: error instanceof Error ? error.message : 'Unknown error'
      })
      
      return this.getEmptyDisplayMetrics()
    }
  }

  /**
   * Updates cost estimates display when workflows resume with new strategies
   * Implements Requirement 8.5: Update cost estimates based on new configuration parameters
   */
  async updateCostEstimatesDisplay(
    workflowIds: string[],
    strategyType: string,
    configurationChanges: any
  ): Promise<{
    updatedEstimates: Array<{
      workflowId: string
      previousEstimate: string
      newEstimate: string
      savings: string
      savingsPercentage: number
    }>
    totalSavings: string
    averageSavings: string
    efficiencyImprovement: number
  }> {
    try {
      const updateResult = await this.costTracker.updateCostEstimatesForResumedWorkflows(
        workflowIds,
        strategyType,
        configurationChanges
      )

      const updatedEstimates = []
      let totalPreviousEstimate = 0
      let totalNewEstimate = 0

      for (const workflowId of workflowIds) {
        const previousEstimate = await this.getPreviousEstimate(workflowId)
        const newEstimate = updateResult.newCostProjections[workflowId] || 0
        const savings = Math.max(0, previousEstimate - newEstimate)
        const savingsPercentage = previousEstimate > 0 ? (savings / previousEstimate) * 100 : 0

        updatedEstimates.push({
          workflowId,
          previousEstimate: this.formatCurrency(previousEstimate),
          newEstimate: this.formatCurrency(newEstimate),
          savings: this.formatCurrency(savings),
          savingsPercentage: Math.round(savingsPercentage * 100) / 100
        })

        totalPreviousEstimate += previousEstimate
        totalNewEstimate += newEstimate
      }

      const totalSavings = Math.max(0, totalPreviousEstimate - totalNewEstimate)
      const averageSavings = workflowIds.length > 0 ? totalSavings / workflowIds.length : 0
      const efficiencyImprovement = totalPreviousEstimate > 0 ? 
        ((totalPreviousEstimate - totalNewEstimate) / totalPreviousEstimate) * 100 : 0

      this.logger.info('Cost estimates display updated', {
        workflowCount: workflowIds.length,
        strategyType,
        totalSavings: this.formatCurrency(totalSavings),
        efficiencyImprovement: `${efficiencyImprovement.toFixed(1)}%`
      })

      return {
        updatedEstimates,
        totalSavings: this.formatCurrency(totalSavings),
        averageSavings: this.formatCurrency(averageSavings),
        efficiencyImprovement: Math.round(efficiencyImprovement * 100) / 100
      }

    } catch (error) {
      this.logger.error('Failed to update cost estimates display', {
        workflowCount: workflowIds.length,
        strategyType,
        error: error instanceof Error ? error.message : 'Unknown error'
      })
      
      return {
        updatedEstimates: [],
        totalSavings: '$0.00',
        averageSavings: '$0.00',
        efficiencyImprovement: 0
      }
    }
  }

  /**
   * Gets real-time cost metrics summary for dashboard widgets
   */
  async getDashboardSummary(): Promise<{
    costSaved: { value: string; trend: string }
    costPrevented: { value: string; trend: string }
    totalSavings: { value: string; growth: string }
    roi: { value: string; status: string }
    recentIncidents: number
    recentPreventions: number
    systemHealth: 'excellent' | 'good' | 'fair' | 'poor'
  }> {
    try {
      const metrics = await this.costTracker.getCostMetrics()
      const recentActivity = await this.getRecentActivity()
      
      const recentIncidents = recentActivity.filter(a => a.type === 'incident_resolved').length
      const recentPreventions = recentActivity.filter(a => a.type === 'budget_prevented').length
      
      return {
        costSaved: {
          value: this.formatCurrency(metrics.costSaved.total),
          trend: this.calculateTrend(metrics.costSaved.total, 'saved')
        },
        costPrevented: {
          value: this.formatCurrency(metrics.costPrevented.total),
          trend: this.calculateTrend(metrics.costPrevented.total, 'prevented')
        },
        totalSavings: {
          value: this.formatCurrency(metrics.totalSavings),
          growth: this.calculateGrowthRate(metrics.totalSavings)
        },
        roi: {
          value: `${Math.round(metrics.roi)}%`,
          status: this.getROIStatus(metrics.roi)
        },
        recentIncidents,
        recentPreventions,
        systemHealth: this.calculateSystemHealth(metrics, recentActivity)
      }

    } catch (error) {
      this.logger.error('Failed to get dashboard summary', {
        error: error instanceof Error ? error.message : 'Unknown error'
      })
      
      return {
        costSaved: { value: '$0.00', trend: 'stable' },
        costPrevented: { value: '$0.00', trend: 'stable' },
        totalSavings: { value: '$0.00', growth: '0%' },
        roi: { value: '0%', status: 'poor' },
        recentIncidents: 0,
        recentPreventions: 0,
        systemHealth: 'poor'
      }
    }
  }

  /**
   * Private helper methods
   */

  private formatCostSavedDisplay(metrics: CostMetrics, recentActivity: any[]): any {
    const lastIncident = recentActivity.find(a => a.type === 'incident_resolved')
    
    return {
      display: this.formatCurrency(metrics.costSaved.total),
      value: metrics.costSaved.total,
      label: 'Cost Saved (Reactive)',
      trend: this.calculateTrend(metrics.costSaved.total, 'saved'),
      trendPercentage: this.calculateTrendPercentage(metrics.costSaved.total, 'saved'),
      recentActivity: lastIncident ? 
        `Last incident: ${this.formatCurrency(lastIncident.amount)} (${this.formatTimeAgo(lastIncident.timestamp)})` :
        'No recent incidents'
    }
  }

  private formatCostPreventedDisplay(metrics: CostMetrics, recentActivity: any[]): any {
    const lastPrevention = recentActivity.find(a => a.type === 'budget_prevented')
    
    return {
      display: this.formatCurrency(metrics.costPrevented.total),
      value: metrics.costPrevented.total,
      label: 'Cost Prevented (Proactive)',
      trend: this.calculateTrend(metrics.costPrevented.total, 'prevented'),
      trendPercentage: this.calculateTrendPercentage(metrics.costPrevented.total, 'prevented'),
      recentActivity: lastPrevention ? 
        `Last prevention: ${this.formatCurrency(lastPrevention.amount)} (${this.formatTimeAgo(lastPrevention.timestamp)})` :
        'No recent preventions'
    }
  }

  private formatTotalSavingsDisplay(metrics: CostMetrics): any {
    return {
      display: this.formatCurrency(metrics.totalSavings),
      value: metrics.totalSavings,
      label: 'Total Savings',
      breakdown: {
        reactive: {
          percentage: metrics.savingsBreakdown.reactivePercentage,
          display: this.formatCurrency(metrics.savingsBreakdown.reactive)
        },
        proactive: {
          percentage: metrics.savingsBreakdown.proactivePercentage,
          display: this.formatCurrency(metrics.savingsBreakdown.proactive)
        }
      }
    }
  }

  private formatROIDisplay(metrics: CostMetrics): any {
    return {
      display: `${Math.round(metrics.roi)}%`,
      value: metrics.roi,
      label: 'Return on Investment',
      status: this.getROIStatus(metrics.roi)
    }
  }

  private formatEfficiencyDisplay(metrics: CostMetrics): any {
    // Calculate efficiency score (0-100)
    const score = this.calculateEfficiencyScore(metrics)
    
    return {
      score,
      display: `${score}/100`,
      label: 'System Efficiency',
      status: this.getEfficiencyStatus(score),
      factors: this.getEfficiencyFactors(metrics, score)
    }
  }

  private formatBreakdowns(metrics: CostMetrics): any {
    return {
      byWorkflowType: this.formatWorkflowTypeBreakdown(metrics),
      byErrorType: this.formatErrorTypeBreakdown(metrics),
      byBudgetType: this.formatBudgetTypeBreakdown(metrics)
    }
  }

  private formatWorkflowTypeBreakdown(metrics: CostMetrics): any[] {
    const combined = new Map<string, { saved: number; prevented: number }>()
    
    // Combine saved and prevented by workflow type
    Object.entries(metrics.costSaved.byWorkflowType).forEach(([type, amount]) => {
      if (!combined.has(type)) combined.set(type, { saved: 0, prevented: 0 })
      combined.get(type)!.saved = amount
    })
    
    Object.entries(metrics.costPrevented.byWorkflowType).forEach(([type, amount]) => {
      if (!combined.has(type)) combined.set(type, { saved: 0, prevented: 0 })
      combined.get(type)!.prevented = amount
    })
    
    return Array.from(combined.entries()).map(([type, amounts]) => {
      const total = amounts.saved + amounts.prevented
      return {
        type,
        costSaved: amounts.saved,
        costPrevented: amounts.prevented,
        total,
        percentage: metrics.totalSavings > 0 ? (total / metrics.totalSavings) * 100 : 0
      }
    }).sort((a, b) => b.total - a.total)
  }

  private formatErrorTypeBreakdown(metrics: CostMetrics): any[] {
    return Object.entries(metrics.costSaved.byErrorType).map(([type, amount]) => ({
      type,
      amount,
      percentage: metrics.costSaved.total > 0 ? (amount / metrics.costSaved.total) * 100 : 0,
      incidents: 1 // Would be calculated from actual incident count
    })).sort((a, b) => b.amount - a.amount)
  }

  private formatBudgetTypeBreakdown(metrics: CostMetrics): any[] {
    return Object.entries(metrics.costPrevented.byBudgetType).map(([type, amount]) => ({
      type,
      amount,
      percentage: metrics.costPrevented.total > 0 ? (amount / metrics.costPrevented.total) * 100 : 0,
      preventions: 1 // Would be calculated from actual prevention count
    })).sort((a, b) => b.amount - a.amount)
  }

  private async calculateTrends(metrics: CostMetrics): Promise<any> {
    // Simplified trend calculation - in a real system this would use historical data
    return {
      daily: [],
      hourly: []
    }
  }

  private formatRecentActivity(recentActivity: any[]): any[] {
    return recentActivity.slice(0, 10).map((activity, index) => ({
      id: `activity-${index}`,
      type: activity.type,
      amount: activity.amount,
      amountDisplay: this.formatCurrency(activity.amount),
      description: this.getActivityDescription(activity),
      timestamp: activity.timestamp,
      timeAgo: this.formatTimeAgo(activity.timestamp),
      icon: this.getActivityIcon(activity.type),
      color: this.getActivityColor(activity.type)
    }))
  }

  private async getRecentActivity(): Promise<any[]> {
    // This would query recent cost-related events from state
    // For now, return empty array
    return []
  }

  private async getPreviousEstimate(workflowId: string): Promise<number> {
    const estimate = await this.state.get('workflow-cost-estimates', workflowId)
    return estimate?.estimatedCost || 0
  }

  private formatCurrency(amount: number): string {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(amount)
  }

  private formatTimeAgo(timestamp: string): string {
    const now = new Date()
    const time = new Date(timestamp)
    const diffMs = now.getTime() - time.getTime()
    const diffMinutes = Math.floor(diffMs / (1000 * 60))
    
    if (diffMinutes < 1) return 'just now'
    if (diffMinutes < 60) return `${diffMinutes} min ago`
    
    const diffHours = Math.floor(diffMinutes / 60)
    if (diffHours < 24) return `${diffHours}h ago`
    
    const diffDays = Math.floor(diffHours / 24)
    return `${diffDays}d ago`
  }

  private calculateTrend(value: number, type: string): 'up' | 'down' | 'stable' {
    // Simplified trend calculation - would use historical data in real implementation
    return 'stable'
  }

  private calculateTrendPercentage(value: number, type: string): number {
    // Simplified trend percentage - would use historical data in real implementation
    return 0
  }

  private calculateGrowthRate(value: number): string {
    // Simplified growth rate - would use historical data in real implementation
    return '0%'
  }

  private getROIStatus(roi: number): 'excellent' | 'good' | 'fair' | 'poor' {
    if (roi >= 300) return 'excellent'
    if (roi >= 200) return 'good'
    if (roi >= 100) return 'fair'
    return 'poor'
  }

  private calculateEfficiencyScore(metrics: CostMetrics): number {
    // Composite efficiency score (0-100)
    let score = 0
    
    // ROI component (0-40 points)
    score += Math.min(40, metrics.roi * 0.1)
    
    // Balance component (0-30 points)
    const balance = 30 - Math.abs(metrics.savingsBreakdown.reactivePercentage - 50) * 0.6
    score += Math.max(0, balance)
    
    // Magnitude component (0-30 points)
    score += Math.min(30, Math.log10(metrics.totalSavings + 1) * 10)
    
    return Math.round(Math.min(100, Math.max(0, score)))
  }

  private getEfficiencyStatus(score: number): 'excellent' | 'good' | 'fair' | 'poor' {
    if (score >= 80) return 'excellent'
    if (score >= 60) return 'good'
    if (score >= 40) return 'fair'
    return 'poor'
  }

  private getEfficiencyFactors(metrics: CostMetrics, score: number): string[] {
    const factors = []
    
    if (metrics.roi > 200) factors.push('High ROI')
    if (metrics.savingsBreakdown.proactivePercentage > 60) factors.push('Strong prevention')
    if (metrics.averageCostPerIncident > 50) factors.push('High-value incidents')
    if (score > 80) factors.push('Excellent performance')
    
    return factors.length > 0 ? factors : ['System learning']
  }

  private calculateSystemHealth(metrics: CostMetrics, recentActivity: any[]): 'excellent' | 'good' | 'fair' | 'poor' {
    const roi = metrics.roi
    const efficiency = this.calculateEfficiencyScore(metrics)
    const activityLevel = recentActivity.length
    
    const healthScore = (roi * 0.4) + (efficiency * 0.4) + (activityLevel * 2)
    
    if (healthScore >= 80) return 'excellent'
    if (healthScore >= 60) return 'good'
    if (healthScore >= 40) return 'fair'
    return 'poor'
  }

  private getActivityDescription(activity: any): string {
    switch (activity.type) {
      case 'incident_resolved':
        return `Incident resolved, saved ${this.formatCurrency(activity.amount)}`
      case 'budget_prevented':
        return `Budget limit prevented ${this.formatCurrency(activity.amount)} overspend`
      case 'antibody_applied':
        return `Antibody applied, instant savings of ${this.formatCurrency(activity.amount)}`
      default:
        return `Cost event: ${this.formatCurrency(activity.amount)}`
    }
  }

  private getActivityIcon(type: string): string {
    const icons = {
      'incident_resolved': '🔧',
      'budget_prevented': '🛡️',
      'antibody_applied': '⚡'
    }
    return icons[type as keyof typeof icons] || '💰'
  }

  private getActivityColor(type: string): string {
    const colors = {
      'incident_resolved': 'blue',
      'budget_prevented': 'green',
      'antibody_applied': 'purple'
    }
    return colors[type as keyof typeof colors] || 'gray'
  }

  private determineDataFreshness(metrics: CostMetrics): 'live' | 'recent' | 'stale' {
    const lastUpdated = new Date(metrics.costSaved.lastUpdated)
    const now = new Date()
    const ageMinutes = (now.getTime() - lastUpdated.getTime()) / (1000 * 60)
    
    if (ageMinutes < 5) return 'live'
    if (ageMinutes < 30) return 'recent'
    return 'stale'
  }

  private getEmptyDisplayMetrics(): DisplayMetrics {
    const now = new Date().toISOString()
    
    return {
      costSaved: {
        display: '$0.00',
        value: 0,
        label: 'Cost Saved (Reactive)',
        trend: 'stable',
        trendPercentage: 0,
        recentActivity: 'No recent incidents'
      },
      costPrevented: {
        display: '$0.00',
        value: 0,
        label: 'Cost Prevented (Proactive)',
        trend: 'stable',
        trendPercentage: 0,
        recentActivity: 'No recent preventions'
      },
      totalSavings: {
        display: '$0.00',
        value: 0,
        label: 'Total Savings',
        breakdown: {
          reactive: { percentage: 0, display: '$0.00' },
          proactive: { percentage: 0, display: '$0.00' }
        }
      },
      roi: {
        display: '0%',
        value: 0,
        label: 'Return on Investment',
        status: 'poor'
      },
      efficiency: {
        score: 0,
        display: '0/100',
        label: 'System Efficiency',
        status: 'poor',
        factors: []
      },
      breakdowns: {
        byWorkflowType: [],
        byErrorType: [],
        byBudgetType: []
      },
      trends: {
        daily: [],
        hourly: []
      },
      recentActivity: [],
      lastUpdated: now,
      updateFrequency: 'real-time',
      dataFreshness: 'stale'
    }
  }
}