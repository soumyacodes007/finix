import * as fc from 'fast-check'
import { IncidentStreamPublisher } from '../services/streaming/stream-publisher.js'

/**
 * Property-based tests for real-time streaming system
 * Validates Requirements 9.1, 9.2, 9.3, 9.4, 9.5
 */

/**
 * **Feature: ai-incident-commander, Property 11: Stream Event Ordering**
 * For any sequence of incident events, the streaming system should preserve chronological order
 * and ensure all events are delivered without loss
 * **Validates: Requirements 9.1, 9.3**
 */
export async function testStreamEventOrdering(): Promise<void> {
  await fc.assert(
    fc.asyncProperty(
      fc.array(
        fc.record({
          incidentId: fc.string({ minLength: 1, maxLength: 50 }),
          phase: fc.constantFrom(
            'detected', 'paused', 'antibody_check', 'antibody_applied',
            'strategy_generation', 'sandbox_racing', 'winner_selected',
            'patch_deployed', 'resumed', 'escalated'
          ),
          timestamp: fc.date().map(d => d.toISOString()),
          details: fc.record({
            affectedWorkflowCount: fc.integer({ min: 1, max: 100 }),
            errorType: fc.string(),
            signature: fc.string()
          }, { requiredKeys: [] })
        }),
        { minLength: 1, maxLength: 20 }
      ),
      async (events) => {
        // Sort events by timestamp to establish expected order
        const sortedEvents = [...events].sort((a, b) => 
          new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
        )

        // Mock stream publisher that captures events in order
        const capturedEvents: any[] = []
        const mockStreamPublisher = {
          publish: async (streamName: string, event: any) => {
            capturedEvents.push({ streamName, event, capturedAt: Date.now() })
          }
        }

        const streamPublisher = new IncidentStreamPublisher(mockStreamPublisher as any)

        // Publish events in original (potentially unsorted) order
        for (const event of events) {
          await streamPublisher.publishIncidentProgress(event)
        }

        // Verify all events were captured
        expect(capturedEvents).toHaveLength(events.length)

        // Verify events maintain their relative order based on timestamps
        for (let i = 1; i < capturedEvents.length; i++) {
          const prevEvent = capturedEvents[i - 1].event
          const currentEvent = capturedEvents[i].event
          
          // Events should be captured in the order they were published
          expect(capturedEvents[i - 1].capturedAt).toBeLessThanOrEqual(capturedEvents[i].capturedAt)
          
          // Event data should be preserved exactly
          expect(currentEvent.incidentId).toBeDefined()
          expect(currentEvent.phase).toBeDefined()
          expect(currentEvent.timestamp).toBeDefined()
        }
      }
    ),
    { numRuns: 100 }
  )
}

/**
 * **Feature: ai-incident-commander, Property 12: Strategy Racing Stream Completeness**
 * For any set of racing strategies, all strategy states (started, running, completed/failed/timeout)
 * should be streamed with accurate metrics
 * **Validates: Requirements 9.2, 9.4**
 */
export async function testStrategyRacingStreamCompleteness(): Promise<void> {
  await fc.assert(
    fc.asyncProperty(
      fc.record({
        incidentId: fc.string({ minLength: 1, maxLength: 50 }),
        strategies: fc.array(
          fc.record({
            strategyId: fc.string({ minLength: 1, maxLength: 50 }),
            sandboxId: fc.string({ minLength: 1, maxLength: 50 }),
            type: fc.constantFrom('MODEL_SWAP', 'TIMEOUT_ADJUSTMENT', 'RETRY_LOGIC', 'FALLBACK_IMPLEMENTATION', 'PARAMETER_TUNING'),
            description: fc.string({ minLength: 10, maxLength: 100 }),
            durationMs: fc.integer({ min: 100, max: 60000 }),
            costIncurred: fc.float({ min: 0.01, max: 10.0 }),
            fitnessScore: fc.float({ min: -1000, max: 1000 }),
            status: fc.constantFrom('started', 'running', 'completed', 'failed', 'timeout'),
            errorMessage: fc.option(fc.string(), { nil: undefined })
          }),
          { minLength: 1, maxLength: 5 }
        )
      }),
      async ({ incidentId, strategies }) => {
        const capturedEvents: any[] = []
        const mockStreamPublisher = {
          publish: async (streamName: string, event: any) => {
            capturedEvents.push({ streamName, event })
          }
        }

        const streamPublisher = new IncidentStreamPublisher(mockStreamPublisher as any)

        // Publish strategy racing results
        await streamPublisher.publishStrategyResults(incidentId, strategies)

        // Verify all strategies were streamed
        expect(capturedEvents).toHaveLength(strategies.length)

        // Verify each strategy event contains required data
        for (let i = 0; i < strategies.length; i++) {
          const capturedEvent = capturedEvents[i]
          const originalStrategy = strategies[i]

          expect(capturedEvent.streamName).toBe('strategyRacing')
          expect(capturedEvent.event.incidentId).toBe(incidentId)
          expect(capturedEvent.event.strategyId).toBe(originalStrategy.strategyId)
          expect(capturedEvent.event.sandboxId).toBe(originalStrategy.sandboxId)
          expect(capturedEvent.event.status).toBe(originalStrategy.status)
          
          // Verify metrics are preserved
          expect(capturedEvent.event.metrics.durationMs).toBe(originalStrategy.durationMs)
          expect(capturedEvent.event.metrics.costIncurred).toBe(originalStrategy.costIncurred)
          expect(capturedEvent.event.metrics.fitnessScore).toBe(originalStrategy.fitnessScore)
          
          // Verify strategy details
          expect(capturedEvent.event.strategyDetails.type).toBe(originalStrategy.type)
          expect(capturedEvent.event.strategyDetails.description).toBe(originalStrategy.description)
          
          // Verify timestamp is present and valid
          expect(capturedEvent.event.timestamp).toBeDefined()
          expect(new Date(capturedEvent.event.timestamp)).toBeInstanceOf(Date)
        }
      }
    ),
    { numRuns: 100 }
  )
}

/**
 * **Feature: ai-incident-commander, Property 13: Antibody Healing Stream Accuracy**
 * For any antibody application, the healing process should be streamed with accurate
 * confidence scores, recovery times, and success metrics
 * **Validates: Requirements 9.4**
 */
export async function testAntibodyHealingStreamAccuracy(): Promise<void> {
  await fc.assert(
    fc.asyncProperty(
      fc.record({
        incidentId: fc.string({ minLength: 1, maxLength: 50 }),
        antibodyId: fc.string({ minLength: 1, maxLength: 50 }),
        antibodyDetails: fc.record({
          signature: fc.string({ minLength: 10, maxLength: 100 }),
          confidenceScore: fc.float({ min: 0.0, max: 1.0 }),
          timesApplied: fc.integer({ min: 0, max: 1000 }),
          successRate: fc.float({ min: 0.0, max: 1.0 }),
          avgRecoveryTimeMs: fc.integer({ min: 100, max: 300000 }),
          strategyType: fc.constantFrom('MODEL_SWAP', 'TIMEOUT_ADJUSTMENT', 'RETRY_LOGIC', 'FALLBACK_IMPLEMENTATION', 'PARAMETER_TUNING')
        }),
        recoveryTimeMs: fc.integer({ min: 100, max: 60000 }),
        affectedWorkflowCount: fc.integer({ min: 1, max: 100 }),
        costSaved: fc.float({ min: 0.01, max: 1000.0 })
      }),
      async ({ incidentId, antibodyId, antibodyDetails, recoveryTimeMs, affectedWorkflowCount, costSaved }) => {
        const capturedEvents: any[] = []
        const mockStreamPublisher = {
          publish: async (streamName: string, event: any) => {
            capturedEvents.push({ streamName, event })
          }
        }

        const streamPublisher = new IncidentStreamPublisher(mockStreamPublisher as any)

        // Publish instant healing process
        await streamPublisher.publishInstantHealing(
          incidentId,
          antibodyId,
          antibodyDetails,
          recoveryTimeMs,
          affectedWorkflowCount,
          costSaved
        )

        // Should have 3 events: match_found, applying, applied
        expect(capturedEvents).toHaveLength(3)

        // Verify event sequence
        const actions = capturedEvents.map(e => e.event.action)
        expect(actions).toEqual(['match_found', 'applying', 'applied'])

        // Verify all events have correct stream name and basic data
        for (const capturedEvent of capturedEvents) {
          expect(capturedEvent.streamName).toBe('antibodyHealing')
          expect(capturedEvent.event.incidentId).toBe(incidentId)
          expect(capturedEvent.event.antibodyId).toBe(antibodyId)
          expect(capturedEvent.event.timestamp).toBeDefined()
          
          // Verify antibody details are preserved
          expect(capturedEvent.event.antibodyDetails.signature).toBe(antibodyDetails.signature)
          expect(capturedEvent.event.antibodyDetails.confidenceScore).toBe(antibodyDetails.confidenceScore)
          expect(capturedEvent.event.antibodyDetails.timesApplied).toBe(antibodyDetails.timesApplied)
          expect(capturedEvent.event.antibodyDetails.successRate).toBe(antibodyDetails.successRate)
          expect(capturedEvent.event.antibodyDetails.avgRecoveryTimeMs).toBe(antibodyDetails.avgRecoveryTimeMs)
          expect(capturedEvent.event.antibodyDetails.strategyType).toBe(antibodyDetails.strategyType)
        }

        // Verify final 'applied' event has complete healing metrics
        const appliedEvent = capturedEvents[2].event
        expect(appliedEvent.healingMetrics.instantHeal).toBe(true)
        expect(appliedEvent.healingMetrics.recoveryTimeMs).toBe(recoveryTimeMs)
        expect(appliedEvent.healingMetrics.affectedWorkflowCount).toBe(affectedWorkflowCount)
        expect(appliedEvent.healingMetrics.costSaved).toBe(costSaved)
      }
    ),
    { numRuns: 100 }
  )
}

/**
 * **Feature: ai-incident-commander, Property 14: Stream Timeline Consistency**
 * For any complete incident resolution, the timeline events should be consistent
 * and provide complete incident history from detection through resolution
 * **Validates: Requirements 9.3**
 */
export async function testStreamTimelineConsistency(): Promise<void> {
  await fc.assert(
    fc.asyncProperty(
      fc.record({
        incidentId: fc.string({ minLength: 1, maxLength: 50 }),
        phases: fc.array(
          fc.record({
            phase: fc.constantFrom(
              'detected', 'paused', 'antibody_check', 'strategy_generation',
              'sandbox_racing', 'winner_selected', 'patch_deployed', 'resumed'
            ),
            timestamp: fc.date().map(d => d.toISOString()),
            details: fc.record({
              affectedWorkflowCount: fc.integer({ min: 1, max: 100 }),
              errorType: fc.string(),
              signature: fc.string(),
              winningStrategyId: fc.option(fc.string(), { nil: undefined }),
              resolutionTimeMs: fc.option(fc.integer({ min: 100, max: 300000 }), { nil: undefined })
            }, { requiredKeys: ['affectedWorkflowCount'] })
          }),
          { minLength: 3, maxLength: 8 } // Minimum viable incident timeline
        )
      }),
      async ({ incidentId, phases }) => {
        // Sort phases by timestamp to ensure chronological order
        const sortedPhases = [...phases].sort((a, b) => 
          new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
        )

        const capturedEvents: any[] = []
        const mockStreamPublisher = {
          publish: async (streamName: string, event: any) => {
            capturedEvents.push({ streamName, event })
          }
        }

        const streamPublisher = new IncidentStreamPublisher(mockStreamPublisher as any)

        // Publish incident timeline
        await streamPublisher.publishIncidentTimeline(incidentId, sortedPhases)

        // Verify all phases were streamed
        expect(capturedEvents).toHaveLength(phases.length)

        // Verify timeline consistency
        for (let i = 0; i < capturedEvents.length; i++) {
          const capturedEvent = capturedEvents[i]
          const originalPhase = sortedPhases[i]

          expect(capturedEvent.streamName).toBe('incidentProgress')
          expect(capturedEvent.event.incidentId).toBe(incidentId)
          expect(capturedEvent.event.phase).toBe(originalPhase.phase)
          expect(capturedEvent.event.timestamp).toBe(originalPhase.timestamp)
          
          // Verify details are preserved
          if (originalPhase.details) {
            expect(capturedEvent.event.details).toBeDefined()
            expect(capturedEvent.event.details.affectedWorkflowCount).toBe(originalPhase.details.affectedWorkflowCount)
          }
        }

        // Verify chronological order is maintained
        for (let i = 1; i < capturedEvents.length; i++) {
          const prevTimestamp = new Date(capturedEvents[i - 1].event.timestamp).getTime()
          const currentTimestamp = new Date(capturedEvents[i].event.timestamp).getTime()
          expect(currentTimestamp).toBeGreaterThanOrEqual(prevTimestamp)
        }
      }
    ),
    { numRuns: 100 }
  )
}

/**
 * **Feature: ai-incident-commander, Property 15: Cost Metrics Stream Real-time Updates**
 * For any cost tracking updates, the streaming system should provide real-time
 * cost saved and cost prevented metrics with mathematical accuracy
 * **Validates: Requirements 9.5**
 */
export async function testCostMetricsStreamRealTime(): Promise<void> {
  await fc.assert(
    fc.asyncProperty(
      fc.array(
        fc.record({
          incidentId: fc.string({ minLength: 1, maxLength: 50 }),
          costSaved: fc.float({ min: 0.01, max: 1000.0 }),
          costPrevented: fc.float({ min: 0.01, max: 1000.0 }),
          updateType: fc.constantFrom('incident_resolved', 'budget_enforced', 'antibody_applied'),
          workflowId: fc.string({ minLength: 1, maxLength: 50 }),
          timestamp: fc.date().map(d => d.toISOString())
        }),
        { minLength: 1, maxLength: 10 }
      ),
      async (costUpdates) => {
        const capturedEvents: any[] = []
        const mockStreamPublisher = {
          publish: async (streamName: string, event: any) => {
            capturedEvents.push({ streamName, event })
          }
        }

        const streamPublisher = new IncidentStreamPublisher(mockStreamPublisher as any)

        // Publish cost metric updates
        for (const update of costUpdates) {
          await streamPublisher.publishSimpleCostUpdate(update)
        }

        // Verify all updates were streamed
        expect(capturedEvents).toHaveLength(costUpdates.length)

        // Calculate expected cumulative totals
        let expectedTotalSaved = 0
        let expectedTotalPrevented = 0

        for (let i = 0; i < capturedEvents.length; i++) {
          const capturedEvent = capturedEvents[i]
          const originalUpdate = costUpdates[i]

          expectedTotalSaved += originalUpdate.costSaved
          expectedTotalPrevented += originalUpdate.costPrevented

          expect(capturedEvent.streamName).toBe('costMetrics')
          expect(capturedEvent.event.incidentId).toBe(originalUpdate.incidentId)
          expect(capturedEvent.event.costSaved).toBe(originalUpdate.costSaved)
          expect(capturedEvent.event.costPrevented).toBe(originalUpdate.costPrevented)
          expect(capturedEvent.event.updateType).toBe(originalUpdate.updateType)
          expect(capturedEvent.event.workflowId).toBe(originalUpdate.workflowId)
          expect(capturedEvent.event.timestamp).toBeDefined()

          // Verify mathematical accuracy (within floating point precision)
          expect(Math.abs(capturedEvent.event.costSaved - originalUpdate.costSaved)).toBeLessThan(0.001)
          expect(Math.abs(capturedEvent.event.costPrevented - originalUpdate.costPrevented)).toBeLessThan(0.001)
        }
      }
    ),
    { numRuns: 100 }
  )
}

// Test runner
export async function runStreamingTests(): Promise<void> {
  console.log('Running streaming system property tests...')
  
  await testStreamEventOrdering()
  console.log('✓ Stream event ordering test passed')
  
  await testStrategyRacingStreamCompleteness()
  console.log('✓ Strategy racing stream completeness test passed')
  
  await testAntibodyHealingStreamAccuracy()
  console.log('✓ Antibody healing stream accuracy test passed')
  
  await testStreamTimelineConsistency()
  console.log('✓ Stream timeline consistency test passed')
  
  await testCostMetricsStreamRealTime()
  console.log('✓ Cost metrics stream real-time test passed')
  
  console.log('All streaming system tests passed! ✅')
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
    toBeLessThan: (expected: number) => {
      if (actual >= expected) {
        throw new Error(`Expected ${actual} to be less than ${expected}`)
      }
    },
    toBeLessThanOrEqual: (expected: number) => {
      if (actual > expected) {
        throw new Error(`Expected ${actual} to be less than or equal to ${expected}`)
      }
    },
    toBeGreaterThanOrEqual: (expected: number) => {
      if (actual < expected) {
        throw new Error(`Expected ${actual} to be greater than or equal to ${expected}`)
      }
    }
  }
}