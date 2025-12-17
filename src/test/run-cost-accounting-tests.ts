import * as fc from 'fast-check'
import { CostTracker } from '../services/cost/cost-tracker.js'

/**
 * Property-Based Tests for Cost Accounting Accuracy
 * **Feature: ai-incident-commander, Property 9: Cost Accounting Accuracy**
 * **Validates: Requirements 8.1, 8.2, 8.3, 8.4**
 */

// Test data generators
const incidentIdArb = fc.string({ minLength: 10, maxLength: 30 }).map(s => `incident-${s}`)
const workflowIdArb = fc.string({ minLength: 5, maxLength: 20 }).map(s => `workflow-${s}`)
const signatureArb = fc.string({ minLength: 64, maxLength: 64 }).map(s => s.padEnd(64, '0'))

const errorTypeArb = fc.constantFrom('RATE_LIMIT_ERROR', 'TIMEOUT_ERROR', 'BUDGET_EXCEEDED')
const budgetTypeArb = fc.constantFrom('workflow', 'workflow-type', 'tenant')
const resolutionMethodArb = fc.constantFrom('antibody', 'race_winner', 'manual')

// Generate incident data for cost calculations
const incidentArb = fc.record({
  incidentId: incidentIdArb,
  signature: signatureArb,
  errorType: errorTypeArb,
  affectedWorkflowType: fc.constantFrom('research-agent', 'data-pipeline', 'content-generation'),
  affectedWorkflowIds: fc.array(workflowIdArb, { minLength: 1, maxLength: 10 }),
  status: fc.constantFrom('RESOLVED', 'ESCALATED'),
  detectedAt: fc.date({ min: new Date('2024-01-01'), max: new Date() }).map(d => d.toISOString()),
  resolvedAt: fc.date({ min: new Date(), max: new Date(Date.now() + 86400000) }).map(d => d.toISOString()),
  resolutionMethod: resolutionMethodArb,
  costSaved: fc.float({ min: 0, max: 1000 }),
  costPrevented: fc.float({ min: 0, max: 1000 }),
  strategiesTested: fc.integer({ min: 0, max: 5 }),
  winningStrategyId: fc.option(fc.string(), { nil: undefined })
})

// Generate budget prevention data
const budgetPreventionArb = fc.record({
  workflowId: workflowIdArb,
  preventedCost: fc.float({ min: 0.01, max: 500 }),
  budgetType: budgetTypeArb,
  estimatedCost: fc.float({ min: 1, max: 1000 }),
  remainingBudget: fc.float({ min: 0, max: 10000 }),
  modelType: fc.option(fc.constantFrom('gpt-4', 'gpt-3.5-turbo', 'claude-sonnet'), { nil: undefined }),
  stepName: fc.option(fc.constantFrom('llm-call', 'data-processing', 'validation'), { nil: undefined }),
  workflowType: fc.option(fc.constantFrom('research-agent', 'data-pipeline', 'content-generation'), { nil: undefined })
})

// Mock state management for cost tracking
class MockCostState {
  private data = new Map<string, Map<string, any>>()

  async get(group: string, key: string): Promise<any> {
    return this.data.get(group)?.get(key)
  }

  async set(group: string, key: string, value: any): Promise<void> {
    if (!this.data.has(group)) {
      this.data.set(group, new Map())
    }
    this.data.get(group)!.set(key, value)
  }

  async delete(group: string, key: string): Promise<void> {
    this.data.get(group)?.delete(key)
  }

  // Test utilities
  getGroupSize(group: string): number {
    return this.data.get(group)?.size || 0
  }

  getAllInGroup(group: string): any[] {
    const groupData = this.data.get(group)
    return groupData ? Array.from(groupData.values()) : []
  }

  clear(): void {
    this.data.clear()
  }

  // Get specific cost metrics
  getReactiveMetrics(): any {
    return this.data.get('cost-metrics')?.get('reactive') || {
      total: 0,
      byIncident: {},
      byWorkflowType: {},
      byErrorType: {},
      lastUpdated: new Date().toISOString()
    }
  }

  getProactiveMetrics(): any {
    return this.data.get('cost-metrics')?.get('proactive') || {
      total: 0,
      byWorkflow: {},
      byWorkflowType: {},
      byBudgetType: {},
      lastUpdated: new Date().toISOString()
    }
  }
}

// Mock logger
const createMockLogger = () => {
  const logs: Array<{ level: string; message: string; data?: any }> = []
  
  return {
    info: (message: string, data?: any) => logs.push({ level: 'info', message, data }),
    error: (message: string, data?: any) => logs.push({ level: 'error', message, data }),
    warn: (message: string, data?: any) => logs.push({ level: 'warn', message, data }),
    debug: (message: string, data?: any) => logs.push({ level: 'debug', message, data }),
    getLogs: () => [...logs],
    clearLogs: () => logs.splice(0, logs.length)
  }
}

/**
 * Property 9: Cost Accounting Accuracy
 * For any system operation (budget enforcement, incident resolution), 
 * both reactive cost saved and proactive cost prevented should be calculated 
 * and tracked separately with mathematical accuracy
 */
describe('Cost Accounting Accuracy Property Tests', () => {
  test('Property 9: Cost Accounting Accuracy - incident cost calculations are mathematically accurate', async () => {
    await fc.assert(
      fc.asyncProperty(
        incidentArb,
        fc.integer({ min: 1000, max: 300000 }), // resolutionDurationMs
        async (incident, resolutionDurationMs) => {
          // Arrange
          const state = new MockCostState()
          const logger = createMockLogger()
          const costTracker = new CostTracker(state, logger)

          // Act - Calculate incident cost saved
          const calculation = await costTracker.calculateIncidentCostSaved(
            incident,
            resolutionDurationMs,
            incident.affectedWorkflowIds
          )

          // Assert - Mathematical accuracy properties
          
          // Property: Cost saved should be non-negative
          expect(calculation.costSaved).toBeGreaterThanOrEqual(0)
          
          // Property: Net savings should equal estimated continued cost minus actual resolution cost
          const expectedNetSavings = calculation.estimatedContinuedCost - calculation.actualResolutionCost
          expect(calculation.netSavings).toBeCloseTo(expectedNetSavings, 2)
          
          // Property: Cost saved should be the maximum of 0 and net savings
          const expectedCostSaved = Math.max(0, expectedNetSavings)
          expect(calculation.costSaved).toBeCloseTo(expectedCostSaved, 2)
          
          // Property: Calculation should be stored with correct incident ID
          expect(calculation.incidentId).toBe(incident.incidentId)
          expect(calculation.signature).toBe(incident.signature)
          expect(calculation.affectedWorkflows).toBe(incident.affectedWorkflowIds.length)
          
          // Property: Calculation timestamp should be recent
          const calculatedAt = new Date(calculation.calculatedAt)
          const now = new Date()
          expect(calculatedAt.getTime()).toBeLessThanOrEqual(now.getTime())
          expect(calculatedAt.getTime()).toBeGreaterThan(now.getTime() - 5000) // Within 5 seconds
          
          // Property: Reactive metrics should be updated correctly
          const reactiveMetrics = state.getReactiveMetrics()
          expect(reactiveMetrics.total).toBeCloseTo(calculation.costSaved, 2)
          expect(reactiveMetrics.byIncident[incident.incidentId]).toBeCloseTo(calculation.costSaved, 2)
        }
      ),
      { numRuns: 100 }
    )
  })

  test('Property 9: Cost Accounting Accuracy - budget prevention calculations are mathematically accurate', async () => {
    await fc.assert(
      fc.asyncProperty(budgetPreventionArb, async (preventionData) => {
        // Arrange
        const state = new MockCostState()
        const logger = createMockLogger()
        const costTracker = new CostTracker(state, logger)

        // Act - Record budget prevention
        const record = await costTracker.recordBudgetPrevention(
          preventionData.workflowId,
          preventionData.preventedCost,
          preventionData.budgetType,
          preventionData.estimatedCost,
          preventionData.remainingBudget,
          {
            modelType: preventionData.modelType,
            stepName: preventionData.stepName,
            workflowType: preventionData.workflowType
          }
        )

        // Assert - Mathematical accuracy properties
        
        // Property: Prevented cost should match input exactly
        expect(record.preventedCost).toBeCloseTo(preventionData.preventedCost, 2)
        
        // Property: Estimated cost should match input exactly
        expect(record.estimatedCost).toBeCloseTo(preventionData.estimatedCost, 2)
        
        // Property: Remaining budget should match input exactly
        expect(record.remainingBudget).toBeCloseTo(preventionData.remainingBudget, 2)
        
        // Property: Budget type should match exactly
        expect(record.budgetType).toBe(preventionData.budgetType)
        
        // Property: Workflow ID should match exactly
        expect(record.workflowId).toBe(preventionData.workflowId)
        
        // Property: Prevention timestamp should be recent
        const preventedAt = new Date(record.preventedAt)
        const now = new Date()
        expect(preventedAt.getTime()).toBeLessThanOrEqual(now.getTime())
        expect(preventedAt.getTime()).toBeGreaterThan(now.getTime() - 5000) // Within 5 seconds
        
        // Property: Proactive metrics should be updated correctly
        const proactiveMetrics = state.getProactiveMetrics()
        expect(proactiveMetrics.total).toBeCloseTo(preventionData.preventedCost, 2)
        expect(proactiveMetrics.byWorkflow[preventionData.workflowId]).toBeCloseTo(preventionData.preventedCost, 2)
        expect(proactiveMetrics.byBudgetType[preventionData.budgetType]).toBeCloseTo(preventionData.preventedCost, 2)
      }),
      { numRuns: 100 }
    )
  })

  test('Property 9: Cost Accounting Accuracy - cumulative metrics maintain mathematical consistency', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(incidentArb, { minLength: 1, maxLength: 5 }),
        fc.array(budgetPreventionArb, { minLength: 1, maxLength: 5 }),
        async (incidents, preventions) => {
          // Arrange
          const state = new MockCostState()
          const logger = createMockLogger()
          const costTracker = new CostTracker(state, logger)

          let expectedReactiveTotal = 0
          let expectedProactiveTotal = 0

          // Act - Process multiple incidents and preventions
          for (const incident of incidents) {
            const calculation = await costTracker.calculateIncidentCostSaved(
              incident,
              60000, // 1 minute resolution
              incident.affectedWorkflowIds
            )
            expectedReactiveTotal += calculation.costSaved
          }

          for (const prevention of preventions) {
            await costTracker.recordBudgetPrevention(
              prevention.workflowId,
              prevention.preventedCost,
              prevention.budgetType,
              prevention.estimatedCost,
              prevention.remainingBudget,
              {
                modelType: prevention.modelType,
                stepName: prevention.stepName,
                workflowType: prevention.workflowType
              }
            )
            expectedProactiveTotal += prevention.preventedCost
          }

          // Get final metrics
          const metrics = await costTracker.getCostMetrics()

          // Assert - Cumulative consistency properties
          
          // Property: Reactive total should equal sum of all incident cost savings
          expect(metrics.costSaved.total).toBeCloseTo(expectedReactiveTotal, 2)
          
          // Property: Proactive total should equal sum of all prevented costs
          expect(metrics.costPrevented.total).toBeCloseTo(expectedProactiveTotal, 2)
          
          // Property: Total savings should equal reactive + proactive
          const expectedTotalSavings = expectedReactiveTotal + expectedProactiveTotal
          expect(metrics.totalSavings).toBeCloseTo(expectedTotalSavings, 2)
          
          // Property: Percentage calculations should be mathematically correct
          if (expectedTotalSavings > 0) {
            const expectedReactivePercentage = (expectedReactiveTotal / expectedTotalSavings) * 100
            const expectedProactivePercentage = (expectedProactiveTotal / expectedTotalSavings) * 100
            
            expect(metrics.savingsBreakdown.reactivePercentage).toBeCloseTo(expectedReactivePercentage, 1)
            expect(metrics.savingsBreakdown.proactivePercentage).toBeCloseTo(expectedProactivePercentage, 1)
            
            // Property: Percentages should sum to 100%
            expect(metrics.savingsBreakdown.reactivePercentage + metrics.savingsBreakdown.proactivePercentage)
              .toBeCloseTo(100, 1)
          }
          
          // Property: Breakdown totals should match overall totals
          expect(metrics.savingsBreakdown.reactive).toBeCloseTo(expectedReactiveTotal, 2)
          expect(metrics.savingsBreakdown.proactive).toBeCloseTo(expectedProactiveTotal, 2)
        }
      ),
      { numRuns: 100 }
    )
  })

  test('Property 9: Cost Accounting Accuracy - cost estimate updates preserve mathematical relationships', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(workflowIdArb, { minLength: 1, maxLength: 10 }),
        fc.constantFrom('MODEL_SWAP', 'TIMEOUT_ADJUSTMENT', 'RETRY_LOGIC', 'FALLBACK_IMPLEMENTATION', 'PARAMETER_TUNING'),
        fc.record({
          model: fc.option(fc.string(), { nil: undefined }),
          timeout: fc.option(fc.integer({ min: 1, max: 300 }), { nil: undefined }),
          maxRetries: fc.option(fc.integer({ min: 1, max: 10 }), { nil: undefined }),
          batchSize: fc.option(fc.integer({ min: 1, max: 100 }), { nil: undefined })
        }),
        async (workflowIds, strategyType, configChanges) => {
          // Arrange
          const state = new MockCostState()
          const logger = createMockLogger()
          const costTracker = new CostTracker(state, logger)

          // Set up initial cost estimates
          const initialEstimates: Record<string, number> = {}
          for (const workflowId of workflowIds) {
            const initialEstimate = Math.random() * 100 + 10 // $10-$110
            initialEstimates[workflowId] = initialEstimate
            
            await state.set('workflow-cost-estimates', workflowId, {
              workflowId,
              estimatedCost: initialEstimate,
              updatedAt: new Date().toISOString()
            })
          }

          // Act - Update cost estimates
          const updateResult = await costTracker.updateCostEstimatesForResumedWorkflows(
            workflowIds,
            strategyType,
            configChanges
          )

          // Assert - Mathematical relationship properties
          
          // Property: Number of updated workflows should match input
          expect(updateResult.updatedWorkflows).toBe(workflowIds.length)
          
          // Property: New cost projections should exist for all workflows
          expect(Object.keys(updateResult.newCostProjections)).toHaveLength(workflowIds.length)
          
          for (const workflowId of workflowIds) {
            expect(updateResult.newCostProjections).toHaveProperty(workflowId)
            expect(updateResult.newCostProjections[workflowId]).toBeGreaterThanOrEqual(0)
          }
          
          // Property: Estimated savings should be non-negative
          expect(updateResult.estimatedSavings).toBeGreaterThanOrEqual(0)
          
          // Property: Estimated savings should equal sum of individual workflow savings
          let calculatedSavings = 0
          for (const workflowId of workflowIds) {
            const initialEstimate = initialEstimates[workflowId]
            const newEstimate = updateResult.newCostProjections[workflowId]
            const workflowSavings = Math.max(0, initialEstimate - newEstimate)
            calculatedSavings += workflowSavings
          }
          
          expect(updateResult.estimatedSavings).toBeCloseTo(calculatedSavings, 2)
          
          // Property: Strategy efficiency should be applied consistently
          // Most strategies should reduce costs (efficiency multiplier < 1.0)
          const totalInitialCost = Object.values(initialEstimates).reduce((sum, cost) => sum + cost, 0)
          const totalNewCost = Object.values(updateResult.newCostProjections).reduce((sum, cost) => sum + cost, 0)
          
          // For most strategy types, new cost should be less than or equal to initial cost
          if (['MODEL_SWAP', 'RETRY_LOGIC', 'FALLBACK_IMPLEMENTATION'].includes(strategyType)) {
            expect(totalNewCost).toBeLessThanOrEqual(totalInitialCost * 1.01) // Allow 1% tolerance
          }
        }
      ),
      { numRuns: 100 }
    )
  })

  test('Property 9: Cost Accounting Accuracy - separate tracking of reactive and proactive costs', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          incidents: fc.array(incidentArb, { minLength: 1, maxLength: 3 }),
          preventions: fc.array(budgetPreventionArb, { minLength: 1, maxLength: 3 })
        }),
        async (testData) => {
          // Arrange
          const state = new MockCostState()
          const logger = createMockLogger()
          const costTracker = new CostTracker(state, logger)

          // Act - Process incidents (reactive) and preventions (proactive) separately
          const reactiveOperations: number[] = []
          const proactiveOperations: number[] = []

          // Process incidents
          for (const incident of testData.incidents) {
            const calculation = await costTracker.calculateIncidentCostSaved(
              incident,
              30000, // 30 seconds
              incident.affectedWorkflowIds
            )
            reactiveOperations.push(calculation.costSaved)
          }

          // Process preventions
          for (const prevention of testData.preventions) {
            await costTracker.recordBudgetPrevention(
              prevention.workflowId,
              prevention.preventedCost,
              prevention.budgetType,
              prevention.estimatedCost,
              prevention.remainingBudget
            )
            proactiveOperations.push(prevention.preventedCost)
          }

          // Get metrics
          const metrics = await costTracker.getCostMetrics()

          // Assert - Separate tracking properties
          
          // Property: Reactive costs should only include incident resolutions
          const expectedReactiveTotal = reactiveOperations.reduce((sum, cost) => sum + cost, 0)
          expect(metrics.costSaved.total).toBeCloseTo(expectedReactiveTotal, 2)
          
          // Property: Proactive costs should only include budget preventions
          const expectedProactiveTotal = proactiveOperations.reduce((sum, cost) => sum + cost, 0)
          expect(metrics.costPrevented.total).toBeCloseTo(expectedProactiveTotal, 2)
          
          // Property: Reactive and proactive metrics should be independent
          // (changing one shouldn't affect the other's calculations)
          expect(metrics.costSaved.total).not.toEqual(metrics.costPrevented.total)
          
          // Property: Each type should have its own breakdown structure
          expect(metrics.costSaved).toHaveProperty('byIncident')
          expect(metrics.costSaved).toHaveProperty('byWorkflowType')
          expect(metrics.costSaved).toHaveProperty('byErrorType')
          
          expect(metrics.costPrevented).toHaveProperty('byWorkflow')
          expect(metrics.costPrevented).toHaveProperty('byWorkflowType')
          expect(metrics.costPrevented).toHaveProperty('byBudgetType')
          
          // Property: Breakdown structures should be different
          expect(Object.keys(metrics.costSaved)).not.toEqual(Object.keys(metrics.costPrevented))
        }
      ),
      { numRuns: 100 }
    )
  })
})

// Export for test runner
export const runCostAccountingTests = () => {
  console.log('Running Cost Accounting Accuracy Property Tests...')
  // Tests will be run by Jest/Vitest test runner
}