import * as fc from 'fast-check'
import { AuditLogger, AuditEntry, StrategyAuditDetails, AntibodyAuditDetails, BudgetAuditDetails } from '../services/audit/audit-logger.js'
import { AuditRetrieval, AuditSearchFilters } from '../services/audit/audit-retrieval.js'

/**
 * Property-based tests for audit trail system
 * **Feature: ai-incident-commander, Property 10: Audit Trail Completeness**
 * **Validates: Requirements 10.1, 10.2, 10.3, 10.4, 10.5**
 */

/**
 * **Feature: ai-incident-commander, Property 16: Audit Entry Completeness**
 * For any incident phase, all required audit fields should be present and valid
 * **Validates: Requirements 10.1, 10.2**
 */
export async function testAuditEntryCompleteness(): Promise<void> {
  await fc.assert(
    fc.asyncProperty(
      fc.record({
        incidentId: fc.string({ minLength: 1, maxLength: 50 }),
        signature: fc.string({ minLength: 10, maxLength: 100 }),
        errorType: fc.constantFrom('RATE_LIMIT_ERROR', 'TIMEOUT_ERROR', 'BUDGET_EXCEEDED'),
        affectedWorkflowIds: fc.array(fc.string({ minLength: 1, maxLength: 50 }), { minLength: 1, maxLength: 10 }),
        detectionDetails: fc.record({
          failureCount: fc.integer({ min: 3, max: 100 }),
          monitoringWindow: fc.integer({ min: 1, max: 60 }),
          groupingCriteria: fc.array(fc.string(), { minLength: 1, maxLength: 5 }),
          detectionAlgorithm: fc.string()
        })
      }),
      async ({ incidentId, signature, errorType, affectedWorkflowIds, detectionDetails }) => {
        // Mock state and logger
        const mockState = {
          auditEntries: new Map<string, AuditEntry>(),
          set: async function(group: string, key: string, value: any) {
            this.auditEntries.set(key, value)
          },
          get: async function(group: string, key: string) {
            return this.auditEntries.get(key)
          },
          getGroup: async function(group: string) {
            const entries: any = {}
            for (const [key, value] of this.auditEntries) {
              if (key.includes(group.split('-')[1])) {
                entries[key] = value
              }
            }
            return entries
          }
        }

        const mockLogger = {
          info: () => {},
          error: () => {},
          warn: () => {}
        }

        const auditLogger = new AuditLogger(mockState, mockLogger)

        // Log incident detection
        await auditLogger.logIncidentDetection(
          incidentId,
          signature,
          errorType,
          affectedWorkflowIds,
          detectionDetails
        )

        // Verify audit entry was created
        const auditEntries = Array.from(mockState.auditEntries.values())
        expect(auditEntries).toHaveLength(1)

        const entry = auditEntries[0]

        // Verify required fields are present and valid
        expect(entry.auditId).toBeDefined()
        expect(entry.auditId).toMatch(/^audit-.*-detection-\d+$/)
        expect(entry.incidentId).toBe(incidentId)
        expect(entry.phase).toBe('detection')
        expect(entry.action).toBe('incident_pattern_detected')
        expect(entry.timestamp).toBeDefined()
        expect(new Date(entry.timestamp)).toBeInstanceOf(Date)
        expect(entry.systemComponent).toBe('incident-monitor')
        expect(entry.outcome).toBe('success')
        expect(entry.metadata).toBeDefined()
        expect(entry.metadata.version).toBeDefined()
        expect(entry.metadata.environment).toBeDefined()
        expect(entry.metadata.correlationId).toBe(incidentId)

        // Verify details are preserved
        expect(entry.details.signature).toBe(signature)
        expect(entry.details.errorType).toBe(errorType)
        expect(entry.details.affectedWorkflowIds).toEqual(affectedWorkflowIds)
        expect(entry.details.affectedWorkflowCount).toBe(affectedWorkflowIds.length)
        expect(entry.details.failureCount).toBe(detectionDetails.failureCount)
        expect(entry.details.monitoringWindow).toBe(detectionDetails.monitoringWindow)
        expect(entry.details.groupingCriteria).toEqual(detectionDetails.groupingCriteria)
        expect(entry.details.detectionAlgorithm).toBe(detectionDetails.detectionAlgorithm)
      }
    ),
    { numRuns: 100 }
  )
}

/**
 * **Feature: ai-incident-commander, Property 17: Strategy Audit Detail Preservation**
 * For any strategy generation and testing, all strategy details, sandbox results,
 * and selection criteria should be accurately logged
 * **Validates: Requirements 10.2**
 */
export async function testStrategyAuditDetailPreservation(): Promise<void> {
  await fc.assert(
    fc.asyncProperty(
      fc.record({
        incidentId: fc.string({ minLength: 1, maxLength: 50 }),
        strategies: fc.array(
          fc.record({
            strategyId: fc.string({ minLength: 1, maxLength: 50 }),
            type: fc.constantFrom('MODEL_SWAP', 'TIMEOUT', 'RETRY', 'FALLBACK', 'PARAMETER'),
            description: fc.string({ minLength: 10, maxLength: 100 }),
            patchCode: fc.string({ minLength: 10, maxLength: 500 }),
            generationMethod: fc.constantFrom('llm', 'template', 'antibody'),
            confidence: fc.float({ min: 0.0, max: 1.0 }),
            llmModel: fc.option(fc.string(), { nil: undefined }),
            generationDurationMs: fc.option(fc.integer({ min: 100, max: 30000 }), { nil: undefined }),
            sandboxResults: fc.option(
              fc.array(
                fc.record({
                  sandboxId: fc.string({ minLength: 1, maxLength: 50 }),
                  status: fc.constantFrom('SUCCESS', 'FAILED', 'TIMEOUT'),
                  durationMs: fc.integer({ min: 100, max: 60000 }),
                  costIncurred: fc.float({ min: 0.01, max: 10.0 }),
                  fitnessScore: fc.float({ min: -1000, max: 1000 }),
                  errorMessage: fc.option(fc.string(), { nil: undefined })
                }),
                { minLength: 1, maxLength: 5 }
              ),
              { nil: undefined }
            )
          }),
          { minLength: 1, maxLength: 5 }
        ),
        generationOutcome: fc.constantFrom('success', 'failure', 'partial'),
        generationDurationMs: fc.integer({ min: 100, max: 30000 }),
        llmModel: fc.option(fc.string(), { nil: undefined })
      }),
      async ({ incidentId, strategies, generationOutcome, generationDurationMs, llmModel }) => {
        const mockState = {
          auditEntries: new Map<string, AuditEntry>(),
          set: async function(group: string, key: string, value: any) {
            this.auditEntries.set(key, value)
          }
        }

        const mockLogger = { info: () => {}, error: () => {}, warn: () => {} }
        const auditLogger = new AuditLogger(mockState, mockLogger)

        // Log strategy generation
        await auditLogger.logStrategyGeneration(
          incidentId,
          strategies as StrategyAuditDetails[],
          generationOutcome as any,
          generationDurationMs,
          llmModel
        )

        // Verify audit entry
        const auditEntries = Array.from(mockState.auditEntries.values())
        expect(auditEntries).toHaveLength(1)

        const entry = auditEntries[0]
        expect(entry.phase).toBe('strategy_generation')
        expect(entry.action).toBe('repair_strategies_generated')
        expect(entry.outcome).toBe(generationOutcome)
        expect(entry.duration).toBe(generationDurationMs)

        // Verify strategy details preservation
        expect(entry.details.strategiesGenerated).toBe(strategies.length)
        expect(entry.details.strategies).toHaveLength(strategies.length)
        expect(entry.details.llmModel).toBe(llmModel)

        // Verify each strategy is preserved accurately
        for (let i = 0; i < strategies.length; i++) {
          const originalStrategy = strategies[i]
          const loggedStrategy = entry.details.strategies[i]

          expect(loggedStrategy.strategyId).toBe(originalStrategy.strategyId)
          expect(loggedStrategy.type).toBe(originalStrategy.type)
          expect(loggedStrategy.description).toBe(originalStrategy.description)
          expect(loggedStrategy.patchCode).toBe(originalStrategy.patchCode)
          expect(loggedStrategy.generationMethod).toBe(originalStrategy.generationMethod)
          expect(loggedStrategy.confidence).toBe(originalStrategy.confidence)

          // Verify sandbox results if present
          if (originalStrategy.sandboxResults) {
            expect(loggedStrategy.sandboxResults).toEqual(originalStrategy.sandboxResults)
          }
        }

        // Verify diversity metrics are calculated
        expect(entry.details.diversityMetrics).toBeDefined()
        expect(entry.details.diversityMetrics.typeDistribution).toBeDefined()
        expect(entry.details.diversityMetrics.confidenceRange).toBeDefined()
        expect(entry.details.diversityMetrics.generationMethodDistribution).toBeDefined()
      }
    ),
    { numRuns: 100 }
  )
}

/**
 * **Feature: ai-incident-commander, Property 18: Antibody Learning Audit Accuracy**
 * For any antibody learning process, confidence evolution and usage history
 * should be accurately tracked and logged
 * **Validates: Requirements 10.3**
 */
export async function testAntibodyLearningAuditAccuracy(): Promise<void> {
  await fc.assert(
    fc.asyncProperty(
      fc.record({
        incidentId: fc.string({ minLength: 1, maxLength: 50 }),
        antibodyDetails: fc.record({
          antibodyId: fc.string({ minLength: 1, maxLength: 50 }),
          incidentSignature: fc.string({ minLength: 10, maxLength: 100 }),
          strategyCode: fc.string({ minLength: 10, maxLength: 500 }),
          confidenceScore: fc.float({ min: 0.0, max: 1.0 }),
          timesApplied: fc.integer({ min: 0, max: 1000 }),
          successRate: fc.float({ min: 0.0, max: 1.0 }),
          avgRecoveryTimeMs: fc.integer({ min: 100, max: 300000 }),
          learningProcess: fc.record({
            sourceIncidentId: fc.string({ minLength: 1, maxLength: 50 }),
            sourceStrategyId: fc.string({ minLength: 1, maxLength: 50 }),
            initialConfidence: fc.float({ min: 0.0, max: 1.0 }),
            confidenceEvolution: fc.array(
              fc.record({
                timestamp: fc.date().map(d => d.toISOString()),
                confidence: fc.float({ min: 0.0, max: 1.0 }),
                reason: fc.string({ minLength: 5, maxLength: 100 })
              }),
              { minLength: 1, maxLength: 10 }
            )
          })
        }),
        learningAction: fc.constantFrom('created', 'applied', 'updated', 'confidence_adjusted'),
        learningOutcome: fc.constantFrom('success', 'failure'),
        applicationDurationMs: fc.option(fc.integer({ min: 100, max: 60000 }), { nil: undefined })
      }),
      async ({ incidentId, antibodyDetails, learningAction, learningOutcome, applicationDurationMs }) => {
        const mockState = {
          auditEntries: new Map<string, AuditEntry>(),
          set: async function(group: string, key: string, value: any) {
            this.auditEntries.set(key, value)
          }
        }

        const mockLogger = { info: () => {}, error: () => {}, warn: () => {} }
        const auditLogger = new AuditLogger(mockState, mockLogger)

        // Log antibody learning
        await auditLogger.logAntibodyLearning(
          incidentId,
          antibodyDetails as AntibodyAuditDetails,
          learningAction as any,
          learningOutcome as any,
          applicationDurationMs
        )

        // Verify audit entry
        const auditEntries = Array.from(mockState.auditEntries.values())
        expect(auditEntries).toHaveLength(1)

        const entry = auditEntries[0]
        expect(entry.phase).toBe('antibody_learning')
        expect(entry.action).toBe(`antibody_${learningAction}`)
        expect(entry.outcome).toBe(learningOutcome)
        expect(entry.duration).toBe(applicationDurationMs)

        // Verify antibody details preservation
        const loggedDetails = entry.details.antibodyDetails
        expect(loggedDetails.antibodyId).toBe(antibodyDetails.antibodyId)
        expect(loggedDetails.incidentSignature).toBe(antibodyDetails.incidentSignature)
        expect(loggedDetails.strategyCode).toBe(antibodyDetails.strategyCode)
        expect(loggedDetails.confidenceScore).toBe(antibodyDetails.confidenceScore)
        expect(loggedDetails.timesApplied).toBe(antibodyDetails.timesApplied)
        expect(loggedDetails.successRate).toBe(antibodyDetails.successRate)
        expect(loggedDetails.avgRecoveryTimeMs).toBe(antibodyDetails.avgRecoveryTimeMs)

        // Verify learning process preservation
        expect(loggedDetails.learningProcess.sourceIncidentId).toBe(antibodyDetails.learningProcess.sourceIncidentId)
        expect(loggedDetails.learningProcess.sourceStrategyId).toBe(antibodyDetails.learningProcess.sourceStrategyId)
        expect(loggedDetails.learningProcess.initialConfidence).toBe(antibodyDetails.learningProcess.initialConfidence)
        expect(loggedDetails.learningProcess.confidenceEvolution).toEqual(antibodyDetails.learningProcess.confidenceEvolution)

        // Verify learning metrics
        expect(entry.details.learningMetrics).toBeDefined()
        expect(entry.details.learningMetrics.confidenceEvolution).toEqual(antibodyDetails.learningProcess.confidenceEvolution)
        expect(entry.details.learningMetrics.usageHistory.timesApplied).toBe(antibodyDetails.timesApplied)
        expect(entry.details.learningMetrics.usageHistory.successRate).toBe(antibodyDetails.successRate)
        expect(entry.details.learningMetrics.usageHistory.avgRecoveryTimeMs).toBe(antibodyDetails.avgRecoveryTimeMs)
      }
    ),
    { numRuns: 100 }
  )
}

/**
 * **Feature: ai-incident-commander, Property 19: Budget Enforcement Audit Tracking**
 * For any budget enforcement action, cost impact and prevention details
 * should be accurately logged with proper metrics
 * **Validates: Requirements 10.4**
 */
export async function testBudgetEnforcementAuditTracking(): Promise<void> {
  await fc.assert(
    fc.asyncProperty(
      fc.record({
        incidentId: fc.option(fc.string({ minLength: 1, maxLength: 50 }), { nil: null }),
        budgetDetails: fc.record({
          workflowId: fc.string({ minLength: 1, maxLength: 50 }),
          workflowType: fc.string({ minLength: 1, maxLength: 50 }),
          tenantId: fc.string({ minLength: 1, maxLength: 50 }),
          budgetType: fc.constantFrom('workflow', 'workflow-type', 'tenant'),
          allocatedBudget: fc.float({ min: 1.0, max: 1000.0 }),
          estimatedCost: fc.float({ min: 0.1, max: 100.0 }),
          preventedCost: fc.float({ min: 0.1, max: 100.0 }),
          enforcementAction: fc.constantFrom('pause', 'deny', 'warn'),
          modelType: fc.constantFrom('gpt-4', 'gpt-3.5-turbo', 'claude-sonnet'),
          inputTokens: fc.integer({ min: 100, max: 10000 }),
          estimatedDuration: fc.integer({ min: 1000, max: 300000 })
        }),
        enforcementAction: fc.constantFrom('prevented', 'paused', 'warned'),
        enforcementOutcome: fc.constantFrom('success', 'failure')
      }),
      async ({ incidentId, budgetDetails, enforcementAction, enforcementOutcome }) => {
        const mockState = {
          auditEntries: new Map<string, AuditEntry>(),
          set: async function(group: string, key: string, value: any) {
            this.auditEntries.set(key, value)
          }
        }

        const mockLogger = { info: () => {}, error: () => {}, warn: () => {} }
        const auditLogger = new AuditLogger(mockState, mockLogger)

        // Log budget enforcement
        await auditLogger.logBudgetEnforcement(
          incidentId,
          budgetDetails as BudgetAuditDetails,
          enforcementAction as any,
          enforcementOutcome as any
        )

        // Verify audit entry
        const auditEntries = Array.from(mockState.auditEntries.values())
        expect(auditEntries).toHaveLength(1)

        const entry = auditEntries[0]
        expect(entry.phase).toBe('budget_enforcement')
        expect(entry.action).toBe(`budget_${enforcementAction}`)
        expect(entry.outcome).toBe(enforcementOutcome)
        expect(entry.incidentId).toBe(incidentId || 'budget-enforcement')

        // Verify budget details preservation
        const loggedDetails = entry.details.budgetDetails
        expect(loggedDetails.workflowId).toBe(budgetDetails.workflowId)
        expect(loggedDetails.workflowType).toBe(budgetDetails.workflowType)
        expect(loggedDetails.tenantId).toBe(budgetDetails.tenantId)
        expect(loggedDetails.budgetType).toBe(budgetDetails.budgetType)
        expect(loggedDetails.allocatedBudget).toBe(budgetDetails.allocatedBudget)
        expect(loggedDetails.estimatedCost).toBe(budgetDetails.estimatedCost)
        expect(loggedDetails.preventedCost).toBe(budgetDetails.preventedCost)
        expect(loggedDetails.enforcementAction).toBe(budgetDetails.enforcementAction)
        expect(loggedDetails.modelType).toBe(budgetDetails.modelType)
        expect(loggedDetails.inputTokens).toBe(budgetDetails.inputTokens)
        expect(loggedDetails.estimatedDuration).toBe(budgetDetails.estimatedDuration)

        // Verify enforcement metrics
        expect(entry.details.enforcementMetrics).toBeDefined()
        expect(entry.details.enforcementMetrics.budgetUtilization).toBe(
          budgetDetails.estimatedCost / budgetDetails.allocatedBudget
        )
        expect(entry.details.enforcementMetrics.preventionEffectiveness).toBe(
          budgetDetails.preventedCost / budgetDetails.estimatedCost
        )
        expect(entry.details.enforcementMetrics.modelEfficiency).toBe(
          budgetDetails.estimatedCost / budgetDetails.inputTokens
        )

        // Verify cost impact
        expect(entry.costImpact).toBeDefined()
        expect(entry.costImpact!.prevented).toBe(budgetDetails.preventedCost)
        if (enforcementAction === 'prevented') {
          expect(entry.costImpact!.saved).toBe(budgetDetails.estimatedCost)
        }
      }
    ),
    { numRuns: 100 }
  )
}

/**
 * **Feature: ai-incident-commander, Property 20: Audit Search and Retrieval Accuracy**
 * For any search filters, the audit retrieval system should return accurate
 * results with proper filtering, pagination, and aggregations
 * **Validates: Requirements 10.5**
 */
export async function testAuditSearchRetrievalAccuracy(): Promise<void> {
  await fc.assert(
    fc.asyncProperty(
      fc.record({
        auditEntries: fc.array(
          fc.record({
            auditId: fc.string({ minLength: 1, maxLength: 50 }),
            incidentId: fc.string({ minLength: 1, maxLength: 50 }),
            phase: fc.constantFrom('detection', 'pause', 'strategy_generation', 'sandbox_racing', 'deployment', 'antibody_learning', 'budget_enforcement'),
            action: fc.string({ minLength: 5, maxLength: 50 }),
            timestamp: fc.date().map(d => d.toISOString()),
            systemComponent: fc.constantFrom('incident-monitor', 'pause-orchestrator', 'strategy-generator', 'sandbox-orchestrator', 'patch-deployer', 'antibody-manager', 'budget-guard'),
            outcome: fc.constantFrom('success', 'failure', 'partial', 'escalated'),
            duration: fc.option(fc.integer({ min: 100, max: 60000 }), { nil: undefined }),
            costImpact: fc.option(
              fc.record({
                saved: fc.option(fc.float({ min: 0.01, max: 100.0 }), { nil: undefined }),
                prevented: fc.option(fc.float({ min: 0.01, max: 100.0 }), { nil: undefined }),
                incurred: fc.option(fc.float({ min: 0.01, max: 100.0 }), { nil: undefined })
              }),
              { nil: undefined }
            ),
            details: fc.record({
              testData: fc.string()
            }),
            metadata: fc.record({
              version: fc.string(),
              environment: fc.string(),
              correlationId: fc.string()
            })
          }),
          { minLength: 5, maxLength: 20 }
        ),
        searchFilters: fc.record({
          phase: fc.option(fc.array(fc.constantFrom('detection', 'pause', 'strategy_generation'), { minLength: 1, maxLength: 3 }), { nil: undefined }),
          outcome: fc.option(fc.array(fc.constantFrom('success', 'failure'), { minLength: 1, maxLength: 2 }), { nil: undefined }),
          systemComponent: fc.option(fc.array(fc.constantFrom('incident-monitor', 'strategy-generator'), { minLength: 1, maxLength: 2 }), { nil: undefined })
        }),
        pagination: fc.record({
          offset: fc.integer({ min: 0, max: 10 }),
          limit: fc.integer({ min: 1, max: 50 })
        })
      }),
      async ({ auditEntries, searchFilters, pagination }) => {
        // Mock state with audit entries
        const mockState = {
          auditData: auditEntries,
          getGroup: async function(group: string) {
            if (group === 'audit-trail') {
              const result: any = {}
              for (const entry of this.auditData) {
                result[entry.auditId] = entry
              }
              return result
            }
            return {}
          }
        }

        const mockLogger = { info: () => {}, error: () => {}, warn: () => {} }
        const auditRetrieval = new AuditRetrieval(mockState, mockLogger)

        // Perform search
        const searchResult = await auditRetrieval.searchAuditEntries(
          searchFilters as AuditSearchFilters,
          pagination
        )

        // Verify total count matches input
        expect(searchResult.totalCount).toBe(auditEntries.length)

        // Verify filtering accuracy
        let expectedFilteredCount = auditEntries.length

        if (searchFilters.phase) {
          expectedFilteredCount = auditEntries.filter(e => 
            searchFilters.phase!.includes(e.phase as any)
          ).length
        }

        if (searchFilters.outcome) {
          const phaseFiltered = searchFilters.phase 
            ? auditEntries.filter(e => searchFilters.phase!.includes(e.phase as any))
            : auditEntries
          
          expectedFilteredCount = phaseFiltered.filter(e => 
            searchFilters.outcome!.includes(e.outcome as any)
          ).length
        }

        if (searchFilters.systemComponent) {
          let filtered = auditEntries
          
          if (searchFilters.phase) {
            filtered = filtered.filter(e => searchFilters.phase!.includes(e.phase as any))
          }
          
          if (searchFilters.outcome) {
            filtered = filtered.filter(e => searchFilters.outcome!.includes(e.outcome as any))
          }
          
          expectedFilteredCount = filtered.filter(e => 
            searchFilters.systemComponent!.includes(e.systemComponent as any)
          ).length
        }

        expect(searchResult.filteredCount).toBe(expectedFilteredCount)

        // Verify pagination
        const expectedReturnedCount = Math.min(
          pagination.limit,
          Math.max(0, expectedFilteredCount - pagination.offset)
        )
        expect(searchResult.entries.length).toBe(expectedReturnedCount)

        // Verify aggregations are calculated
        expect(searchResult.aggregations).toBeDefined()
        expect(searchResult.aggregations.byPhase).toBeDefined()
        expect(searchResult.aggregations.byOutcome).toBeDefined()
        expect(searchResult.aggregations.byComponent).toBeDefined()
        expect(typeof searchResult.aggregations.totalCostSaved).toBe('number')
        expect(typeof searchResult.aggregations.totalCostPrevented).toBe('number')
        expect(typeof searchResult.aggregations.avgDuration).toBe('number')

        // Verify returned entries match filters
        for (const entry of searchResult.entries) {
          if (searchFilters.phase) {
            expect(searchFilters.phase).toContain(entry.phase)
          }
          if (searchFilters.outcome) {
            expect(searchFilters.outcome).toContain(entry.outcome)
          }
          if (searchFilters.systemComponent) {
            expect(searchFilters.systemComponent).toContain(entry.systemComponent)
          }
        }
      }
    ),
    { numRuns: 100 }
  )
}

// Test runner
export async function runAuditTrailTests(): Promise<void> {
  console.log('Running audit trail system property tests...')
  
  await testAuditEntryCompleteness()
  console.log('✓ Audit entry completeness test passed')
  
  await testStrategyAuditDetailPreservation()
  console.log('✓ Strategy audit detail preservation test passed')
  
  await testAntibodyLearningAuditAccuracy()
  console.log('✓ Antibody learning audit accuracy test passed')
  
  await testBudgetEnforcementAuditTracking()
  console.log('✓ Budget enforcement audit tracking test passed')
  
  await testAuditSearchRetrievalAccuracy()
  console.log('✓ Audit search and retrieval accuracy test passed')
  
  console.log('All audit trail system tests passed! ✅')
}

// Mock expect function for testing
function expect(actual: any) {
  return {
    toBe: (expected: any) => {
      if (actual !== expected) {
        throw new Error(`Expected ${actual} to be ${expected}`)
      }
    },
    toEqual: (expected: any) => {
      if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        throw new Error(`Expected ${JSON.stringify(actual)} to equal ${JSON.stringify(expected)}`)
      }
    },
    toBeDefined: () => {
      if (actual === undefined) {
        throw new Error(`Expected ${actual} to be defined`)
      }
    },
    toHaveLength: (expected: number) => {
      if (actual.length !== expected) {
        throw new Error(`Expected length ${actual.length} to be ${expected}`)
      }
    },
    toBeInstanceOf: (expected: any) => {
      if (!(actual instanceof expected)) {
        throw new Error(`Expected ${actual} to be instance of ${expected}`)
      }
    },
    toContain: (expected: any) => {
      if (!actual.includes(expected)) {
        throw new Error(`Expected ${actual} to contain ${expected}`)
      }
    },
    toMatch: (pattern: RegExp) => {
      if (!pattern.test(actual)) {
        throw new Error(`Expected ${actual} to match ${pattern}`)
      }
    }
  }
}