/**
 * Comprehensive audit logging service for AI Incident Commander
 * Maintains complete audit trails with timestamps for all incident phases
 * Requirements: 10.1, 10.2, 10.3, 10.4
 */

export interface AuditEntry {
  auditId: string
  incidentId: string
  phase: 'detection' | 'pause' | 'strategy_generation' | 'sandbox_racing' | 
         'deployment' | 'antibody_learning' | 'budget_enforcement' | 'resume'
  action: string
  timestamp: string
  userId?: string
  systemComponent: string
  details: Record<string, any>
  outcome: 'success' | 'failure' | 'partial' | 'escalated'
  duration?: number
  costImpact?: {
    saved?: number
    prevented?: number
    incurred?: number
  }
  metadata: {
    version: string
    environment: string
    correlationId: string
  }
}

export interface StrategyAuditDetails {
  strategyId: string
  type: string
  description: string
  patchCode: string
  generationMethod: 'llm' | 'template' | 'antibody'
  confidence: number
  llmModel?: string
  generationDurationMs?: number
  sandboxResults?: {
    sandboxId: string
    status: string
    durationMs: number
    costIncurred: number
    fitnessScore: number
    errorMessage?: string
  }[]
  selectionCriteria?: {
    fitnessFormula: string
    winningScore: number
    totalCandidates: number
  }
}

export interface AntibodyAuditDetails {
  antibodyId: string
  incidentSignature: string
  strategyCode: string
  confidenceScore: number
  timesApplied: number
  successRate: number
  avgRecoveryTimeMs: number
  learningProcess: {
    sourceIncidentId: string
    sourceStrategyId: string
    initialConfidence: number
    confidenceEvolution: Array<{
      timestamp: string
      confidence: number
      reason: string
    }>
  }
}

export interface BudgetAuditDetails {
  workflowId: string
  workflowType: string
  tenantId: string
  budgetType: 'workflow' | 'workflow-type' | 'tenant'
  allocatedBudget: number
  estimatedCost: number
  preventedCost: number
  enforcementAction: 'pause' | 'deny' | 'warn'
  modelType: string
  inputTokens: number
  estimatedDuration: number
}

export class AuditLogger {
  constructor(
    private state: any,
    private logger: any
  ) {}

  /**
   * Log incident detection and analysis
   * Requirement 10.1: Complete audit trails with timestamps for each phase
   */
  async logIncidentDetection(
    incidentId: string,
    signature: string,
    errorType: string,
    affectedWorkflowIds: string[],
    detectionDetails: {
      failureCount: number
      monitoringWindow: number
      groupingCriteria: string[]
      detectionAlgorithm: string
    }
  ): Promise<void> {
    const auditEntry: AuditEntry = {
      auditId: `audit-${incidentId}-detection-${Date.now()}`,
      incidentId,
      phase: 'detection',
      action: 'incident_pattern_detected',
      timestamp: new Date().toISOString(),
      systemComponent: 'incident-monitor',
      details: {
        signature,
        errorType,
        affectedWorkflowIds,
        affectedWorkflowCount: affectedWorkflowIds.length,
        ...detectionDetails
      },
      outcome: 'success',
      metadata: {
        version: '1.0.0',
        environment: process.env.NODE_ENV || 'development',
        correlationId: incidentId
      }
    }

    await this.storeAuditEntry(auditEntry)
    this.logger.info('Incident detection audit logged', {
      auditId: auditEntry.auditId,
      incidentId,
      signature
    })
  }

  /**
   * Log strategy generation and testing details
   * Requirement 10.2: Log all strategy details, sandbox results, and selection criteria
   */
  async logStrategyGeneration(
    incidentId: string,
    strategies: StrategyAuditDetails[],
    generationOutcome: 'success' | 'failure' | 'partial',
    generationDurationMs: number,
    llmModel?: string,
    errorDetails?: string
  ): Promise<void> {
    const auditEntry: AuditEntry = {
      auditId: `audit-${incidentId}-strategies-${Date.now()}`,
      incidentId,
      phase: 'strategy_generation',
      action: 'repair_strategies_generated',
      timestamp: new Date().toISOString(),
      systemComponent: 'strategy-generator',
      details: {
        strategiesGenerated: strategies.length,
        strategies,
        llmModel,
        errorDetails,
        diversityMetrics: this.calculateStrategyDiversity(strategies)
      },
      outcome: generationOutcome,
      duration: generationDurationMs,
      metadata: {
        version: '1.0.0',
        environment: process.env.NODE_ENV || 'development',
        correlationId: incidentId
      }
    }

    await this.storeAuditEntry(auditEntry)
    this.logger.info('Strategy generation audit logged', {
      auditId: auditEntry.auditId,
      incidentId,
      strategiesCount: strategies.length,
      outcome: generationOutcome
    })
  }

  /**
   * Log sandbox racing results and winner selection
   * Requirement 10.2: Log sandbox results and selection criteria
   */
  async logSandboxRacing(
    incidentId: string,
    strategies: StrategyAuditDetails[],
    winnerStrategyId: string | null,
    racingDurationMs: number,
    selectionCriteria: {
      fitnessFormula: string
      winningScore?: number
      totalCandidates: number
    },
    racingOutcome: 'success' | 'failure' | 'escalated'
  ): Promise<void> {
    const auditEntry: AuditEntry = {
      auditId: `audit-${incidentId}-racing-${Date.now()}`,
      incidentId,
      phase: 'sandbox_racing',
      action: 'strategy_racing_completed',
      timestamp: new Date().toISOString(),
      systemComponent: 'sandbox-orchestrator',
      details: {
        strategies,
        winnerStrategyId,
        selectionCriteria,
        racingMetrics: {
          totalStrategies: strategies.length,
          successfulSandboxes: strategies.filter(s => 
            s.sandboxResults?.some(r => r.status === 'SUCCESS')
          ).length,
          failedSandboxes: strategies.filter(s => 
            s.sandboxResults?.some(r => r.status === 'FAILED')
          ).length,
          timedOutSandboxes: strategies.filter(s => 
            s.sandboxResults?.some(r => r.status === 'TIMEOUT')
          ).length,
          totalCost: strategies.reduce((sum, s) => 
            sum + (s.sandboxResults?.reduce((sSum, r) => sSum + r.costIncurred, 0) || 0), 0
          ),
          avgDuration: strategies.reduce((sum, s) => 
            sum + (s.sandboxResults?.reduce((sSum, r) => sSum + r.durationMs, 0) || 0), 0
          ) / Math.max(strategies.length, 1)
        }
      },
      outcome: racingOutcome,
      duration: racingDurationMs,
      costImpact: {
        incurred: strategies.reduce((sum, s) => 
          sum + (s.sandboxResults?.reduce((sSum, r) => sSum + r.costIncurred, 0) || 0), 0
        )
      },
      metadata: {
        version: '1.0.0',
        environment: process.env.NODE_ENV || 'development',
        correlationId: incidentId
      }
    }

    await this.storeAuditEntry(auditEntry)
    this.logger.info('Sandbox racing audit logged', {
      auditId: auditEntry.auditId,
      incidentId,
      winnerStrategyId,
      outcome: racingOutcome
    })
  }

  /**
   * Log antibody learning process and confidence evolution
   * Requirement 10.3: Record antibody learning process and confidence evolution
   */
  async logAntibodyLearning(
    incidentId: string,
    antibodyDetails: AntibodyAuditDetails,
    learningAction: 'created' | 'applied' | 'updated' | 'confidence_adjusted',
    learningOutcome: 'success' | 'failure',
    applicationDurationMs?: number
  ): Promise<void> {
    const auditEntry: AuditEntry = {
      auditId: `audit-${incidentId}-antibody-${Date.now()}`,
      incidentId,
      phase: 'antibody_learning',
      action: `antibody_${learningAction}`,
      timestamp: new Date().toISOString(),
      systemComponent: 'antibody-manager',
      details: {
        antibodyDetails,
        learningMetrics: {
          confidenceEvolution: antibodyDetails.learningProcess.confidenceEvolution,
          usageHistory: {
            timesApplied: antibodyDetails.timesApplied,
            successRate: antibodyDetails.successRate,
            avgRecoveryTimeMs: antibodyDetails.avgRecoveryTimeMs
          }
        }
      },
      outcome: learningOutcome,
      duration: applicationDurationMs,
      metadata: {
        version: '1.0.0',
        environment: process.env.NODE_ENV || 'development',
        correlationId: incidentId
      }
    }

    await this.storeAuditEntry(auditEntry)
    this.logger.info('Antibody learning audit logged', {
      auditId: auditEntry.auditId,
      incidentId,
      antibodyId: antibodyDetails.antibodyId,
      action: learningAction,
      outcome: learningOutcome
    })
  }

  /**
   * Log budget enforcement actions and cost impact
   * Requirement 10.4: Log budget enforcement actions and cost impact
   */
  async logBudgetEnforcement(
    incidentId: string | null,
    budgetDetails: BudgetAuditDetails,
    enforcementAction: 'prevented' | 'paused' | 'warned',
    enforcementOutcome: 'success' | 'failure'
  ): Promise<void> {
    const auditEntry: AuditEntry = {
      auditId: `audit-budget-${budgetDetails.workflowId}-${Date.now()}`,
      incidentId: incidentId || 'budget-enforcement',
      phase: 'budget_enforcement',
      action: `budget_${enforcementAction}`,
      timestamp: new Date().toISOString(),
      systemComponent: 'budget-guard',
      details: {
        budgetDetails,
        enforcementMetrics: {
          budgetUtilization: budgetDetails.estimatedCost / budgetDetails.allocatedBudget,
          preventionEffectiveness: budgetDetails.preventedCost / budgetDetails.estimatedCost,
          modelEfficiency: budgetDetails.estimatedCost / budgetDetails.inputTokens
        }
      },
      outcome: enforcementOutcome,
      costImpact: {
        prevented: budgetDetails.preventedCost,
        saved: enforcementAction === 'prevented' ? budgetDetails.estimatedCost : 0
      },
      metadata: {
        version: '1.0.0',
        environment: process.env.NODE_ENV || 'development',
        correlationId: incidentId || budgetDetails.workflowId
      }
    }

    await this.storeAuditEntry(auditEntry)
    this.logger.info('Budget enforcement audit logged', {
      auditId: auditEntry.auditId,
      workflowId: budgetDetails.workflowId,
      action: enforcementAction,
      preventedCost: budgetDetails.preventedCost
    })
  }

  /**
   * Log deployment actions and patch application
   */
  async logDeployment(
    incidentId: string,
    strategyId: string,
    deploymentAction: 'patch_applied' | 'rollback_executed' | 'escalated',
    deploymentOutcome: 'success' | 'failure',
    deploymentDurationMs: number,
    patchDetails: {
      patchCode: string
      configurationType: string
      affectedWorkflowIds: string[]
      rollbackPlan?: string
    }
  ): Promise<void> {
    const auditEntry: AuditEntry = {
      auditId: `audit-${incidentId}-deployment-${Date.now()}`,
      incidentId,
      phase: 'deployment',
      action: deploymentAction,
      timestamp: new Date().toISOString(),
      systemComponent: 'patch-deployer',
      details: {
        strategyId,
        patchDetails,
        deploymentMetrics: {
          affectedWorkflowCount: patchDetails.affectedWorkflowIds.length,
          deploymentComplexity: this.calculateDeploymentComplexity(patchDetails.patchCode),
          rollbackAvailable: !!patchDetails.rollbackPlan
        }
      },
      outcome: deploymentOutcome,
      duration: deploymentDurationMs,
      metadata: {
        version: '1.0.0',
        environment: process.env.NODE_ENV || 'development',
        correlationId: incidentId
      }
    }

    await this.storeAuditEntry(auditEntry)
    this.logger.info('Deployment audit logged', {
      auditId: auditEntry.auditId,
      incidentId,
      strategyId,
      action: deploymentAction,
      outcome: deploymentOutcome
    })
  }

  /**
   * Store audit entry in state management
   */
  private async storeAuditEntry(entry: AuditEntry): Promise<void> {
    try {
      // Store in audit trail group
      await this.state.set('audit-trail', entry.auditId, entry)
      
      // Store in incident-specific audit group for easy retrieval
      await this.state.set(`audit-incident-${entry.incidentId}`, entry.auditId, entry)
      
      // Store in phase-specific group for filtering
      await this.state.set(`audit-phase-${entry.phase}`, entry.auditId, entry)
      
      // Store in component-specific group for system analysis
      await this.state.set(`audit-component-${entry.systemComponent}`, entry.auditId, entry)

    } catch (error) {
      this.logger.error('Failed to store audit entry', {
        auditId: entry.auditId,
        error: error instanceof Error ? error.message : 'Unknown error'
      })
      throw error
    }
  }

  /**
   * Calculate strategy diversity metrics for audit analysis
   */
  private calculateStrategyDiversity(strategies: StrategyAuditDetails[]): {
    typeDistribution: Record<string, number>
    confidenceRange: { min: number; max: number; avg: number }
    generationMethodDistribution: Record<string, number>
  } {
    const typeDistribution: Record<string, number> = {}
    const generationMethodDistribution: Record<string, number> = {}
    let confidenceSum = 0

    for (const strategy of strategies) {
      typeDistribution[strategy.type] = (typeDistribution[strategy.type] || 0) + 1
      generationMethodDistribution[strategy.generationMethod] = 
        (generationMethodDistribution[strategy.generationMethod] || 0) + 1
      confidenceSum += strategy.confidence
    }

    const confidences = strategies.map(s => s.confidence)
    
    return {
      typeDistribution,
      confidenceRange: {
        min: Math.min(...confidences),
        max: Math.max(...confidences),
        avg: confidenceSum / strategies.length
      },
      generationMethodDistribution
    }
  }

  /**
   * Calculate deployment complexity for audit metrics
   */
  private calculateDeploymentComplexity(patchCode: string): 'low' | 'medium' | 'high' {
    try {
      const patch = JSON.parse(patchCode)
      const changeCount = Object.keys(patch).length
      
      if (changeCount <= 2) return 'low'
      if (changeCount <= 5) return 'medium'
      return 'high'
    } catch {
      return 'medium' // Default for unparseable patches
    }
  }
}