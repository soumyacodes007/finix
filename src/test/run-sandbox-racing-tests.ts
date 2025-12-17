import * as fc from 'fast-check'
import { handler as sandboxOrchestratorHandler } from '../immune/sandbox-orchestrator.step.js'
import { calculateFitnessScore, selectWinningStrategy } from '../utils/fitness-scoring.js'
import type { StrategiesGeneratedEvent } from '../types/events.js'
import type { SandboxResult, SandboxStatus } from '../types/strategy.js'

/**
 * Property-Based Tests for Sandbox Racing Fairness
 * **Feature: ai-incident-commander, Property 6: Sandbox Racing Fairness**
 * **Validates: Requirements 5.1, 5.2, 5.3, 5.4, 5.5**
 */

// Test data generators
const strategyTypeArb = fc.constantFrom('MODEL_SWAP', 'TIMEOUT_ADJUSTMENT', 'RETRY_LOGIC', 'FALLBACK_IMPLEMENTATION', 'PARAMETER_TUNING')
const incidentIdArb = fc.string({ minLength: 10, maxLength: 30 }).map(s => `incident-${s}`)
const signatureArb = fc.string({ minLength: 64, maxLength: 64 }).map(s => s.padEnd(64, '0'))
const sandboxStatusArb = fc.constantFrom('SUCCESS', 'FAILED', 'TIMEOUT')

const strategyArb = fc.record({
  strategyId: fc.string({ minLength: 10, maxLength: 30 }).map(s => `strategy-${s}`),
  incidentId: incidentIdArb,
  type: strategyTypeArb,
  description: fc.string({ minLength: 20, maxLength: 100 }),
  patchCode: fc.oneof(
    fc.constant('{"model": "gpt-4", "provider": "openai"}'),
    fc.constant('{"timeout": 30000, "retryTimeout": 5000}'),
    fc.constant('{"maxRetries": 3, "backoffMultiplier": 2}'),
    fc.constant('{"fallbackModel": "gpt-3.5-turbo", "gracefulDegradation": true}'),
    fc.constant('{"batchSize": 10, "rateLimit": 100}')
  ),
  generationMethod: fc.constantFrom('llm', 'template', 'antibody'),
  confidence: fc.float({ min: 0, max: 1, noNaN: true }),
  estimatedCost: fc.float({ min: 0.1, max: 10, noNaN: true }),
  estimatedDuration: fc.integer({ min: 100, max: 5000 }),
  createdAt: fc.date().map(d => d.toISOString())
})

const strategiesGeneratedEventArb = fc.record({
  incidentId: incidentIdArb,
  signature: signatureArb,
  strategies: fc.array(strategyArb, { minLength: 5, maxLength: 5 }), // Exactly 5 strategies
  generationMethod: fc.constantFrom('llm', 'template', 'antibody'),
  totalStrategies: fc.constant(5),
  generatedAt: fc.date().map(d => d.toISOString()),
  llmModel: fc.option(fc.constantFrom('llama-3.1-70b-versatile', 'gpt-4', 'claude-sonnet')),
  generationDurationMs: fc.integer({ min: 1000, max: 30000 })
})

const sandboxResultArb = fc.record({
  sandboxId: fc.string({ minLength: 10, maxLength: 30 }).map(s => `sandbox-${s}`),
  strategyId: fc.string({ minLength: 10, maxLength: 30 }).map(s => `strategy-${s}`),
  status: sandboxStatusArb,
  durationMs: fc.integer({ min: 100, max: 60000 }),
  costIncurred: fc.float({ min: 0.1, max: 10, noNaN: true }),
  fitnessScore: fc.float({ min: -1000, max: 1000, noNaN: true }),
  errorMessage: fc.option(fc.string({ minLength: 10, maxLength: 100 }), { nil: undefined }),
  completedAt: fc.date().map(d => d.toISOString())
})

// Mock state management
class MockState {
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

  async getGroup(group: string): Promise<any[]> {
    const groupData = this.data.get(group)
    return groupData ? Array.from(groupData.values()) : []
  }

  getSandboxResults(): SandboxResult[] {
    const results = this.data.get('sandbox-results')
    return results ? Array.from(results.values()) : []
  }

  getIncident(signature: string): any {
    return this.data.get('incidents')?.get(signature)
  }
}

// Mock logger
const mockLogger = {
  info: () => {},
  error: () => {},
  warn: () => {},
  debug: () => {}
}

// Mock emit function
const createMockEmit = () => {
  const events: Array<{ topic: string; data: any }> = []
  
  const emit = async ({ topic, data }: { topic: string; data: any }) => {
    events.push({ topic, data })
  }
  
  return { emit, events }
}

/**
 * Property 6: Sandbox Racing Fairness
 * For any set of 5 repair strategies, each should be tested in an isolated sandbox 
 * with identical conditions, and the strategy with the highest fitness score should be selected as winner
 */
describe('Sandbox Racing Fairness Property Tests', () => {
  test('Property 6: Sandbox Racing Fairness - all strategies get equal testing opportunity', async () => {
    await fc.assert(
      fc.asyncProperty(strategiesGeneratedEventArb, async (eventData) => {
        // Arrange
        const state = new MockState()
        const { emit, events } = createMockEmit()
        
        // Pre-populate incident data
        await state.set('incidents', eventData.signature, {
          incidentId: eventData.incidentId,
          signature: eventData.signature,
          status: 'RACING',
          affectedWorkflowType: 'test-workflow'
        })

        // Act - Execute sandbox orchestrator
        await sandboxOrchestratorHandler({
          data: eventData,
          emit,
          logger: mockLogger,
          state
        })

        // Assert - All strategies should be tested fairly
        const sandboxResults = state.getSandboxResults()
        
        // Property: Exactly 5 sandbox results (one per strategy) - Requirement 5.1
        expect(sandboxResults).toHaveLength(5)
        
        // Property: Each strategy gets exactly one sandbox - Requirement 5.2
        const strategyIds = eventData.strategies.map(s => s.strategyId)
        const testedStrategyIds = sandboxResults.map(r => r.strategyId)
        
        for (const strategyId of strategyIds) {
          const testCount = testedStrategyIds.filter(id => id === strategyId).length
          expect(testCount).toBe(1) // Each strategy tested exactly once
        }
        
        // Property: All sandbox results have required fields - Requirement 5.3
        for (const result of sandboxResults) {
          expect(result.sandboxId).toBeTruthy()
          expect(result.strategyId).toBeTruthy()
          expect(['SUCCESS', 'FAILED', 'TIMEOUT']).toContain(result.status)
          expect(result.durationMs).toBeGreaterThan(0)
          expect(result.costIncurred).toBeGreaterThanOrEqual(0)
          expect(typeof result.fitnessScore).toBe('number')
          expect(result.completedAt).toBeTruthy()
        }
        
        // Property: Fitness scores are calculated correctly - Requirement 5.4
        for (const result of sandboxResults) {
          const expectedScore = calculateFitnessScore(result.status, result.costIncurred, result.durationMs)
          expect(Math.abs(result.fitnessScore - expectedScore)).toBeLessThan(0.001)
        }
      }),
      { numRuns: 50 }
    )
  })

  test('Property 6: Sandbox Racing Fairness - winner selection is deterministic and correct', async () => {
    await fc.assert(
      fc.asyncProperty(strategiesGeneratedEventArb, async (eventData) => {
        // Arrange
        const state = new MockState()
        const { emit, events } = createMockEmit()
        
        await state.set('incidents', eventData.signature, {
          incidentId: eventData.incidentId,
          signature: eventData.signature,
          status: 'RACING',
          affectedWorkflowType: 'test-workflow'
        })

        // Act
        await sandboxOrchestratorHandler({
          data: eventData,
          emit,
          logger: mockLogger,
          state
        })

        // Assert - Winner selection should be deterministic and correct
        const sandboxResults = state.getSandboxResults()
        const winnerEvents = events.filter(e => e.topic === 'winner-selected')
        const escalationEvents = events.filter(e => e.topic === 'escalate-to-human')
        
        // Property: Either winner selected OR escalation (never both) - Requirement 5.5
        expect(winnerEvents.length + escalationEvents.length).toBe(1)
        
        if (winnerEvents.length === 1) {
          const winnerEvent = winnerEvents[0]
          const expectedWinner = selectWinningStrategy(sandboxResults)
          
          // Property: Selected winner has highest fitness score - Requirement 5.5
          expect(expectedWinner).toBeTruthy()
          expect(winnerEvent.data.winningStrategy.strategyId).toBe(expectedWinner!.strategyId)
          expect(winnerEvent.data.winningStrategy.fitnessScore).toBe(expectedWinner!.fitnessScore)
          
          // Property: Winner must have highest score among all results
          for (const result of sandboxResults) {
            expect(expectedWinner!.fitnessScore).toBeGreaterThanOrEqual(result.fitnessScore)
          }
        } else {
          // Property: Escalation only when all strategies fail
          const hasSuccessfulStrategy = sandboxResults.some(r => r.status === 'SUCCESS')
          expect(hasSuccessfulStrategy).toBe(false)
        }
      }),
      { numRuns: 30 }
    )
  })

  test('Property 6: Sandbox Racing Fairness - timeout handling is consistent', async () => {
    await fc.assert(
      fc.asyncProperty(strategiesGeneratedEventArb, async (eventData) => {
        // Arrange
        const state = new MockState()
        const { emit, events } = createMockEmit()
        
        await state.set('incidents', eventData.signature, {
          incidentId: eventData.incidentId,
          signature: eventData.signature,
          status: 'RACING',
          affectedWorkflowType: 'test-workflow'
        })

        // Act
        await sandboxOrchestratorHandler({
          data: eventData,
          emit,
          logger: mockLogger,
          state
        })

        // Assert - Timeout handling should be consistent
        const sandboxResults = state.getSandboxResults()
        
        // Property: No sandbox should exceed 60-second timeout - Requirement 5.5
        for (const result of sandboxResults) {
          expect(result.durationMs).toBeLessThanOrEqual(60000)
        }
        
        // Property: Timed out sandboxes have appropriate status and fitness score
        const timedOutResults = sandboxResults.filter(r => r.status === 'TIMEOUT')
        for (const result of timedOutResults) {
          expect(result.durationMs).toBe(60000) // Should be exactly timeout duration
          expect(result.errorMessage).toBeTruthy()
          
          // Timeout fitness score should be negative (0 - cost - duration/10)
          const expectedScore = calculateFitnessScore('TIMEOUT', result.costIncurred, result.durationMs)
          expect(Math.abs(result.fitnessScore - expectedScore)).toBeLessThan(0.001)
          expect(result.fitnessScore).toBeLessThan(0) // Should be negative
        }
      }),
      { numRuns: 30 }
    )
  })

  test('Property 6: Sandbox Racing Fairness - incident status progression is correct', async () => {
    await fc.assert(
      fc.asyncProperty(strategiesGeneratedEventArb, async (eventData) => {
        // Arrange
        const state = new MockState()
        const { emit, events } = createMockEmit()
        
        // Start with RACING status
        await state.set('incidents', eventData.signature, {
          incidentId: eventData.incidentId,
          signature: eventData.signature,
          status: 'RACING',
          affectedWorkflowType: 'test-workflow'
        })

        // Act
        await sandboxOrchestratorHandler({
          data: eventData,
          emit,
          logger: mockLogger,
          state
        })

        // Assert - Incident status should progress correctly
        const updatedIncident = state.getIncident(eventData.signature)
        const winnerEvents = events.filter(e => e.topic === 'winner-selected')
        const escalationEvents = events.filter(e => e.topic === 'escalate-to-human')
        
        // Property: Status progresses based on outcome
        if (winnerEvents.length === 1) {
          expect(updatedIncident.status).toBe('DEPLOYING')
          expect(updatedIncident.winnerStrategyId).toBeTruthy()
        } else {
          expect(updatedIncident.status).toBe('ESCALATED')
          expect(escalationEvents.length).toBe(1)
        }
        
        // Property: Incident metadata is updated correctly
        expect(updatedIncident.sandboxResults).toBe(5)
        expect(typeof updatedIncident.successfulSandboxes).toBe('number')
        expect(updatedIncident.racingCompletedAt).toBeTruthy()
      }),
      { numRuns: 30 }
    )
  })
})

// Standalone fitness score property tests
describe('Fitness Score Calculation Property Tests', () => {
  test('Property 6: Fitness Score Formula - success bonus is always applied correctly', async () => {
    await fc.assert(
      fc.property(
        fc.record({
          status: sandboxStatusArb,
          cost: fc.float({ min: 0, max: 100, noNaN: true }),
          duration: fc.integer({ min: 1, max: 60000 })
        }),
        ({ status, cost, duration }) => {
          const score = calculateFitnessScore(status, cost, duration)
          
          // Property: Success gives 1000 point bonus
          if (status === 'SUCCESS') {
            expect(score).toBeGreaterThan(1000 - cost - (duration / 10) - 0.001)
            expect(score).toBeLessThan(1000 - cost - (duration / 10) + 0.001)
          } else {
            // Failed/timeout strategies should have negative scores (no success bonus)
            expect(score).toBeLessThan(0.001)
            expect(score).toBeGreaterThan(-cost - (duration / 10) - 0.001)
          }
        }
      ),
      { numRuns: 100 }
    )
  })

  test('Property 6: Winner Selection - highest score always wins', async () => {
    await fc.assert(
      fc.property(
        fc.array(sandboxResultArb, { minLength: 1, maxLength: 10 }),
        (results) => {
          // Recalculate fitness scores to ensure consistency
          const correctedResults = results.map(r => ({
            ...r,
            fitnessScore: calculateFitnessScore(r.status, r.costIncurred, r.durationMs)
          }))
          
          const winner = selectWinningStrategy(correctedResults)
          
          // Property: Winner should exist
          expect(winner).toBeTruthy()
          
          // Property: Winner should have highest or tied-highest score
          const maxScore = Math.max(...correctedResults.map(r => r.fitnessScore))
          expect(winner!.fitnessScore).toBe(maxScore)
          
          // Property: All other results should have score <= winner's score
          for (const result of correctedResults) {
            expect(result.fitnessScore).toBeLessThanOrEqual(winner!.fitnessScore)
          }
        }
      ),
      { numRuns: 100 }
    )
  })
})

// Export for test runner
export const runSandboxRacingTests = () => {
  console.log('Running Sandbox Racing Fairness Property Tests...')
  // Tests will be run by Jest/Vitest test runner
}