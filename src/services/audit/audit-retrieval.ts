/**
 * Audit data retrieval and search service
 * Provides comprehensive incident history with searchable and filterable records
 * Requirement 10.5: Searchable and filterable audit records
 */

import { AuditEntry } from './audit-logger.js'

export interface AuditSearchFilters {
  incidentId?: string
  phase?: string[]
  action?: string[]
  outcome?: string[]
  systemComponent?: string[]
  dateRange?: {
    start: string
    end: string
  }
  costImpact?: {
    minSaved?: number
    maxSaved?: number
    minPrevented?: number
    maxPrevented?: number
  }
  duration?: {
    min?: number
    max?: number
  }
  textSearch?: string
}

export interface AuditSearchResult {
  entries: AuditEntry[]
  totalCount: number
  filteredCount: number
  aggregations: {
    byPhase: Record<string, number>
    byOutcome: Record<string, number>
    byComponent: Record<string, number>
    totalCostSaved: number
    totalCostPrevented: number
    avgDuration: number
  }
}

export interface IncidentAuditSummary {
  incidentId: string
  signature?: string
  timeline: Array<{
    phase: string
    action: string
    timestamp: string
    outcome: string
    duration?: number
  }>
  totalDuration: number
  resolutionMethod: 'antibody' | 'strategy' | 'manual' | 'escalated'
  costImpact: {
    saved: number
    prevented: number
    incurred: number
  }
  strategiesGenerated: number
  sandboxesRun: number
  antibodiesInvolved: string[]
  auditEntryCount: number
}

export class AuditRetrieval {
  constructor(
    private state: any,
    private logger: any
  ) {}

  /**
   * Search audit entries with comprehensive filtering
   * Requirement 10.5: Searchable and filterable records
   */
  async searchAuditEntries(
    filters: AuditSearchFilters,
    pagination: { offset: number; limit: number } = { offset: 0, limit: 100 }
  ): Promise<AuditSearchResult> {
    try {
      this.logger.info('Searching audit entries', { filters, pagination })

      // Get all audit entries
      const allEntries = await this.getAllAuditEntries()
      
      // Apply filters
      const filteredEntries = this.applyFilters(allEntries, filters)
      
      // Sort by timestamp (newest first)
      filteredEntries.sort((a, b) => 
        new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
      )
      
      // Apply pagination
      const paginatedEntries = filteredEntries.slice(
        pagination.offset,
        pagination.offset + pagination.limit
      )
      
      // Calculate aggregations
      const aggregations = this.calculateAggregations(filteredEntries)

      const result: AuditSearchResult = {
        entries: paginatedEntries,
        totalCount: allEntries.length,
        filteredCount: filteredEntries.length,
        aggregations
      }

      this.logger.info('Audit search completed', {
        totalCount: result.totalCount,
        filteredCount: result.filteredCount,
        returnedCount: paginatedEntries.length
      })

      return result

    } catch (error) {
      this.logger.error('Audit search failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        filters
      })
      throw error
    }
  }

  /**
   * Get complete audit history for a specific incident
   * Requirement 10.5: Comprehensive incident history
   */
  async getIncidentAuditHistory(incidentId: string): Promise<IncidentAuditSummary> {
    try {
      this.logger.info('Retrieving incident audit history', { incidentId })

      // Get all audit entries for this incident
      const incidentEntries = await this.state.getGroup(`audit-incident-${incidentId}`) || []
      
      if (incidentEntries.length === 0) {
        throw new Error(`No audit entries found for incident: ${incidentId}`)
      }

      // Sort by timestamp
      incidentEntries.sort((a: AuditEntry, b: AuditEntry) => 
        new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
      )

      // Build timeline
      const timeline = incidentEntries.map((entry: AuditEntry) => ({
        phase: entry.phase,
        action: entry.action,
        timestamp: entry.timestamp,
        outcome: entry.outcome,
        duration: entry.duration
      }))

      // Calculate metrics
      const totalDuration = this.calculateIncidentDuration(incidentEntries)
      const resolutionMethod = this.determineResolutionMethod(incidentEntries)
      const costImpact = this.calculateIncidentCostImpact(incidentEntries)
      const strategiesGenerated = this.countStrategiesGenerated(incidentEntries)
      const sandboxesRun = this.countSandboxesRun(incidentEntries)
      const antibodiesInvolved = this.extractAntibodiesInvolved(incidentEntries)

      // Extract signature from detection entry
      const detectionEntry = incidentEntries.find((e: AuditEntry) => e.phase === 'detection')
      const signature = detectionEntry?.details?.signature

      const summary: IncidentAuditSummary = {
        incidentId,
        signature,
        timeline,
        totalDuration,
        resolutionMethod,
        costImpact,
        strategiesGenerated,
        sandboxesRun,
        antibodiesInvolved,
        auditEntryCount: incidentEntries.length
      }

      this.logger.info('Incident audit history retrieved', {
        incidentId,
        entryCount: incidentEntries.length,
        resolutionMethod,
        totalDuration
      })

      return summary

    } catch (error) {
      this.logger.error('Failed to retrieve incident audit history', {
        incidentId,
        error: error instanceof Error ? error.message : 'Unknown error'
      })
      throw error
    }
  }

  /**
   * Get audit statistics for system analysis
   */
  async getAuditStatistics(
    dateRange?: { start: string; end: string }
  ): Promise<{
    totalIncidents: number
    resolutionMethods: Record<string, number>
    avgResolutionTime: number
    totalCostSaved: number
    totalCostPrevented: number
    phaseDistribution: Record<string, number>
    outcomeDistribution: Record<string, number>
    componentActivity: Record<string, number>
    antibodyEffectiveness: {
      totalApplications: number
      successRate: number
      avgRecoveryTime: number
    }
  }> {
    try {
      this.logger.info('Calculating audit statistics', { dateRange })

      const allEntries = await this.getAllAuditEntries()
      
      // Filter by date range if provided
      const filteredEntries = dateRange 
        ? allEntries.filter(entry => {
            const entryDate = new Date(entry.timestamp)
            return entryDate >= new Date(dateRange.start) && entryDate <= new Date(dateRange.end)
          })
        : allEntries

      // Calculate statistics
      const uniqueIncidents = new Set(filteredEntries.map(e => e.incidentId)).size
      const resolutionMethods = this.calculateResolutionMethodDistribution(filteredEntries)
      const avgResolutionTime = this.calculateAverageResolutionTime(filteredEntries)
      const totalCostSaved = this.sumCostImpact(filteredEntries, 'saved')
      const totalCostPrevented = this.sumCostImpact(filteredEntries, 'prevented')
      const phaseDistribution = this.calculatePhaseDistribution(filteredEntries)
      const outcomeDistribution = this.calculateOutcomeDistribution(filteredEntries)
      const componentActivity = this.calculateComponentActivity(filteredEntries)
      const antibodyEffectiveness = this.calculateAntibodyEffectiveness(filteredEntries)

      const statistics = {
        totalIncidents: uniqueIncidents,
        resolutionMethods,
        avgResolutionTime,
        totalCostSaved,
        totalCostPrevented,
        phaseDistribution,
        outcomeDistribution,
        componentActivity,
        antibodyEffectiveness
      }

      this.logger.info('Audit statistics calculated', {
        totalIncidents: uniqueIncidents,
        entriesAnalyzed: filteredEntries.length,
        dateRange
      })

      return statistics

    } catch (error) {
      this.logger.error('Failed to calculate audit statistics', {
        error: error instanceof Error ? error.message : 'Unknown error',
        dateRange
      })
      throw error
    }
  }

  /**
   * Export audit data for compliance reporting
   */
  async exportAuditData(
    filters: AuditSearchFilters,
    format: 'json' | 'csv' = 'json'
  ): Promise<string> {
    try {
      this.logger.info('Exporting audit data', { filters, format })

      const searchResult = await this.searchAuditEntries(filters, { offset: 0, limit: 10000 })
      
      if (format === 'csv') {
        return this.convertToCSV(searchResult.entries)
      } else {
        return JSON.stringify({
          exportTimestamp: new Date().toISOString(),
          filters,
          totalEntries: searchResult.filteredCount,
          aggregations: searchResult.aggregations,
          entries: searchResult.entries
        }, null, 2)
      }

    } catch (error) {
      this.logger.error('Failed to export audit data', {
        error: error instanceof Error ? error.message : 'Unknown error',
        filters,
        format
      })
      throw error
    }
  }

  /**
   * Get all audit entries from state management
   */
  private async getAllAuditEntries(): Promise<AuditEntry[]> {
    const auditGroup = await this.state.getGroup('audit-trail') || []
    return Object.values(auditGroup) as AuditEntry[]
  }

  /**
   * Apply search filters to audit entries
   */
  private applyFilters(entries: AuditEntry[], filters: AuditSearchFilters): AuditEntry[] {
    return entries.filter(entry => {
      // Incident ID filter
      if (filters.incidentId && entry.incidentId !== filters.incidentId) {
        return false
      }

      // Phase filter
      if (filters.phase && !filters.phase.includes(entry.phase)) {
        return false
      }

      // Action filter
      if (filters.action && !filters.action.includes(entry.action)) {
        return false
      }

      // Outcome filter
      if (filters.outcome && !filters.outcome.includes(entry.outcome)) {
        return false
      }

      // System component filter
      if (filters.systemComponent && !filters.systemComponent.includes(entry.systemComponent)) {
        return false
      }

      // Date range filter
      if (filters.dateRange) {
        const entryDate = new Date(entry.timestamp)
        const startDate = new Date(filters.dateRange.start)
        const endDate = new Date(filters.dateRange.end)
        if (entryDate < startDate || entryDate > endDate) {
          return false
        }
      }

      // Cost impact filter
      if (filters.costImpact && entry.costImpact) {
        if (filters.costImpact.minSaved && (entry.costImpact.saved || 0) < filters.costImpact.minSaved) {
          return false
        }
        if (filters.costImpact.maxSaved && (entry.costImpact.saved || 0) > filters.costImpact.maxSaved) {
          return false
        }
        if (filters.costImpact.minPrevented && (entry.costImpact.prevented || 0) < filters.costImpact.minPrevented) {
          return false
        }
        if (filters.costImpact.maxPrevented && (entry.costImpact.prevented || 0) > filters.costImpact.maxPrevented) {
          return false
        }
      }

      // Duration filter
      if (filters.duration && entry.duration) {
        if (filters.duration.min && entry.duration < filters.duration.min) {
          return false
        }
        if (filters.duration.max && entry.duration > filters.duration.max) {
          return false
        }
      }

      // Text search filter
      if (filters.textSearch) {
        const searchText = filters.textSearch.toLowerCase()
        const searchableText = JSON.stringify(entry).toLowerCase()
        if (!searchableText.includes(searchText)) {
          return false
        }
      }

      return true
    })
  }

  /**
   * Calculate aggregations for search results
   */
  private calculateAggregations(entries: AuditEntry[]): AuditSearchResult['aggregations'] {
    const byPhase: Record<string, number> = {}
    const byOutcome: Record<string, number> = {}
    const byComponent: Record<string, number> = {}
    let totalCostSaved = 0
    let totalCostPrevented = 0
    let totalDuration = 0
    let durationCount = 0

    for (const entry of entries) {
      byPhase[entry.phase] = (byPhase[entry.phase] || 0) + 1
      byOutcome[entry.outcome] = (byOutcome[entry.outcome] || 0) + 1
      byComponent[entry.systemComponent] = (byComponent[entry.systemComponent] || 0) + 1

      if (entry.costImpact?.saved) {
        totalCostSaved += entry.costImpact.saved
      }
      if (entry.costImpact?.prevented) {
        totalCostPrevented += entry.costImpact.prevented
      }
      if (entry.duration) {
        totalDuration += entry.duration
        durationCount++
      }
    }

    return {
      byPhase,
      byOutcome,
      byComponent,
      totalCostSaved,
      totalCostPrevented,
      avgDuration: durationCount > 0 ? totalDuration / durationCount : 0
    }
  }

  /**
   * Calculate total incident duration from audit entries
   */
  private calculateIncidentDuration(entries: AuditEntry[]): number {
    if (entries.length === 0) return 0

    const firstEntry = entries[0]
    const lastEntry = entries[entries.length - 1]
    
    return new Date(lastEntry.timestamp).getTime() - new Date(firstEntry.timestamp).getTime()
  }

  /**
   * Determine how the incident was resolved
   */
  private determineResolutionMethod(entries: AuditEntry[]): IncidentAuditSummary['resolutionMethod'] {
    const antibodyEntry = entries.find(e => e.action.includes('antibody_applied'))
    if (antibodyEntry) return 'antibody'

    const deploymentEntry = entries.find(e => e.phase === 'deployment' && e.outcome === 'success')
    if (deploymentEntry) return 'strategy'

    const escalatedEntry = entries.find(e => e.outcome === 'escalated')
    if (escalatedEntry) return 'escalated'

    return 'manual'
  }

  /**
   * Calculate cost impact for an incident
   */
  private calculateIncidentCostImpact(entries: AuditEntry[]): IncidentAuditSummary['costImpact'] {
    let saved = 0
    let prevented = 0
    let incurred = 0

    for (const entry of entries) {
      if (entry.costImpact?.saved) saved += entry.costImpact.saved
      if (entry.costImpact?.prevented) prevented += entry.costImpact.prevented
      if (entry.costImpact?.incurred) incurred += entry.costImpact.incurred
    }

    return { saved, prevented, incurred }
  }

  /**
   * Count strategies generated for an incident
   */
  private countStrategiesGenerated(entries: AuditEntry[]): number {
    const strategyEntry = entries.find(e => e.phase === 'strategy_generation')
    return strategyEntry?.details?.strategiesGenerated || 0
  }

  /**
   * Count sandboxes run for an incident
   */
  private countSandboxesRun(entries: AuditEntry[]): number {
    const racingEntry = entries.find(e => e.phase === 'sandbox_racing')
    return racingEntry?.details?.strategies?.length || 0
  }

  /**
   * Extract antibodies involved in an incident
   */
  private extractAntibodiesInvolved(entries: AuditEntry[]): string[] {
    const antibodyIds: string[] = []
    
    for (const entry of entries) {
      if (entry.details?.antibodyDetails?.antibodyId) {
        antibodyIds.push(entry.details.antibodyDetails.antibodyId)
      }
    }

    return [...new Set(antibodyIds)] // Remove duplicates
  }

  // Additional helper methods for statistics calculation...
  private calculateResolutionMethodDistribution(entries: AuditEntry[]): Record<string, number> {
    const methods: Record<string, number> = {}
    const incidentGroups = this.groupEntriesByIncident(entries)
    
    for (const incidentEntries of Object.values(incidentGroups)) {
      const method = this.determineResolutionMethod(incidentEntries as AuditEntry[])
      methods[method] = (methods[method] || 0) + 1
    }
    
    return methods
  }

  private calculateAverageResolutionTime(entries: AuditEntry[]): number {
    const incidentGroups = this.groupEntriesByIncident(entries)
    let totalDuration = 0
    let incidentCount = 0
    
    for (const incidentEntries of Object.values(incidentGroups)) {
      const duration = this.calculateIncidentDuration(incidentEntries as AuditEntry[])
      if (duration > 0) {
        totalDuration += duration
        incidentCount++
      }
    }
    
    return incidentCount > 0 ? totalDuration / incidentCount : 0
  }

  private sumCostImpact(entries: AuditEntry[], type: 'saved' | 'prevented' | 'incurred'): number {
    return entries.reduce((sum, entry) => {
      return sum + (entry.costImpact?.[type] || 0)
    }, 0)
  }

  private calculatePhaseDistribution(entries: AuditEntry[]): Record<string, number> {
    const distribution: Record<string, number> = {}
    for (const entry of entries) {
      distribution[entry.phase] = (distribution[entry.phase] || 0) + 1
    }
    return distribution
  }

  private calculateOutcomeDistribution(entries: AuditEntry[]): Record<string, number> {
    const distribution: Record<string, number> = {}
    for (const entry of entries) {
      distribution[entry.outcome] = (distribution[entry.outcome] || 0) + 1
    }
    return distribution
  }

  private calculateComponentActivity(entries: AuditEntry[]): Record<string, number> {
    const activity: Record<string, number> = {}
    for (const entry of entries) {
      activity[entry.systemComponent] = (activity[entry.systemComponent] || 0) + 1
    }
    return activity
  }

  private calculateAntibodyEffectiveness(entries: AuditEntry[]): {
    totalApplications: number
    successRate: number
    avgRecoveryTime: number
  } {
    const antibodyEntries = entries.filter(e => e.action.includes('antibody'))
    const applications = antibodyEntries.filter(e => e.action === 'antibody_applied')
    const successes = applications.filter(e => e.outcome === 'success')
    
    const totalRecoveryTime = applications.reduce((sum, entry) => {
      return sum + (entry.duration || 0)
    }, 0)
    
    return {
      totalApplications: applications.length,
      successRate: applications.length > 0 ? successes.length / applications.length : 0,
      avgRecoveryTime: applications.length > 0 ? totalRecoveryTime / applications.length : 0
    }
  }

  private groupEntriesByIncident(entries: AuditEntry[]): Record<string, AuditEntry[]> {
    const groups: Record<string, AuditEntry[]> = {}
    for (const entry of entries) {
      if (!groups[entry.incidentId]) {
        groups[entry.incidentId] = []
      }
      groups[entry.incidentId].push(entry)
    }
    return groups
  }

  private convertToCSV(entries: AuditEntry[]): string {
    if (entries.length === 0) return ''

    const headers = [
      'auditId', 'incidentId', 'phase', 'action', 'timestamp', 
      'systemComponent', 'outcome', 'duration', 'costSaved', 
      'costPrevented', 'costIncurred', 'details'
    ]

    const rows = entries.map(entry => [
      entry.auditId,
      entry.incidentId,
      entry.phase,
      entry.action,
      entry.timestamp,
      entry.systemComponent,
      entry.outcome,
      entry.duration || '',
      entry.costImpact?.saved || '',
      entry.costImpact?.prevented || '',
      entry.costImpact?.incurred || '',
      JSON.stringify(entry.details).replace(/"/g, '""') // Escape quotes for CSV
    ])

    return [headers, ...rows]
      .map(row => row.map(cell => `"${cell}"`).join(','))
      .join('\n')
  }
}