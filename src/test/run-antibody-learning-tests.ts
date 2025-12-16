import * as fc from 'fast-check'
import { handler as antibodyLearnerHandler } from '../immune/antibody-learner.step.js'
import { handler as antibodyApplicatorHandler } from '../immune/antibody-applicator.step.js'
import { AntibodyManager } from '../services/antibody/antibody-manager.js'

/**
 * Property-Based Tests for Antibody Learning Cycle
 * **Feature: ai-incident-commander, Property 8: Antibody Learning Cycle**
 * **Validates: Requirements 7.1, 7.2, 7.3, 7.4**
 */

// Test data generators
const incidentIdArb = fc.string({ minLength: 10, maxLength: 30 }).map(s => `incident-${s}`)
const signatureArb = fc.string({ minLength: 64, maxLength: 64 }).map(s => s.padEnd(64, '0'))
const workflowIdArb = fc.string({ minLength: 5, maxLength: 20 }).map(s => `workflow-${s}`)
const strategyIdArb = fc.string({ minLength: 10, maxLength: 30 }).map(s => `strategy-${s}`)

const strategyTypeArb = fc.constantFrom(
  'MODEL_SWAP', 
  'TIMEOUT_ADJUSTMENT', 
  'RETRY_LOGIC', 
  'FALLBACK_IMPLEMENTATION', 
  'PARAMETER_TUNING'
)

const errorTypeArb = fc.constantFrom('RATE_LIMIT_ERROR', 'TIMEOUT_ERROR', 'BUDGET_EXCEEDED')

// Generate successful bulk resume completion event
const bulkResumeCompletedArb = fc.record({
  incidentId: incidentIdArb,
  signature: signatureArb,
  totalWorkflows: fc.integer({ min: 1, max: 10 }),
  successfulResumes: fc.integer({ min: 1, max: 10 }),
  failedResumes: fc.integer({ min: 0, max: 2 }),
  resumeResults: fc.array(fc.record({
    workflowId: workflowIdArb,
    status: fc.constantFrom('success', 'failed'),
    snapshotId: fc.option(fc.string()),
    resumedAt: fc.option(fc.date().map(d => d.toISOString())),
    error: fc.option(fc.string()),
    attemptedAt: fc.option(fc.date().map(d => d.toISOString()))
  }), { minLength: 1, maxLength: 10 }),
  resolutionMethod: fc.constant('patch-deployed'),
  completedAt: fc.date().map(d => d.toISOString())
}).map(data => ({
  ...data,
  successfulResumes: Math.min(data.successfulResumes, data.totalWorkflows),
  failedResumes: Math.max(0, data.totalWorkflows - data.successfulResumes)
}))

// Generate bulk pause completion event for antibody application
const bulkPauseCompletedArb = fc.record({
  incidentId: incidentIdArb,
  signature: signatureArb,
  totalWorkflows: fc.integer({ min: 1, max: 10 }),
  successfulPauses: fc.integer({ min: 1, max: 10 }),
  failedPauses: fc.integer({ min: 0, max: 2 }),
  pauseResults: fc.array(fc.record({
    workflowId: workflowIdArb,
    status: fc.constantFrom('success', 'failed'),
    snapshotId: fc.option(fc.string()),
    error: fc.option(fc.string())
  }), { minLength: 1, maxLength: 10 }),
  errorType: errorTypeArb,
  errorDetails: fc.string({ minLength: 10, maxLength: 100 }),
  completedAt: fc.date().map(d => d.toISOString())
})

// Mock state management with antibody tracking
class MockAntibodyState {
  private data = new Map<string, Map<string, any>>()
  private antibodyCount = 0

  async get(group: string, key: string): Promise<any> {
    return this.data.get(group)?.get(key)
  }

  async set(group: string, key: string, value: any): Promise<void> {
    if (!this.data.has(group)) {
      this.data.set(group, new Map())
    }
    this.data.get(group)!.set(key, value)
    
    if (group === 'antibodies') {
      this.antibodyCount++
    }
  }

  async delete(group: string, key: string): Promise<void> {
    const deleted = this.data.get(group)?.delete(key)
    if (deleted && group === 'antibodies') {
      this.antibodyCount--
    }
  }

  // Test utilities
  getGroupSize(group: string): number {
    return this.data.get(group)?.size || 0
  }

  getAllAntibodies(): any[] {
    const antibodyGroup = this.data.get('antibodies')
    return antibodyGroup ? Array.from(antibodyGroup.values()) : []
  }

  getAntibodyBySignature(signature: string): any | null {
    const antibodies = this.getAllAntibodies()
    return antibodies.find(a => a.incidentSignature === signature) || null
  }

  hasIncident(signature: string): boolean {
    return this.data.get('incidents')?.has(signature) || false
  }

  getIncident(signature: string): any | null {
    return this.data.get('incidents')?.get(signature) || null
  }

  // Simulate deployed patch configuration
  setDeployedPatch(incident: any, strategyType: string) {
    const configKey = `step-config-${incident.signature}`
    const configuration = this.generateMockConfiguration(strategyType)
    
    this.data.get('step-configurations')?.set(configKey, {
      type: strategyType,
      configuration,
      appliedAt: new Date().toISOString(),
      incidentSignature: incident.signature
    })
  }

  private generateMockConfiguration(strategyType: string): any {
    switch (strategyType) {
      case 'MODEL_SWAP':
        return { model: 'gpt-4', provider: 'openai', maxTokens: 4000 }
      case 'TIMEOUT_ADJUSTMENT':
        return { timeout: 30, timeoutUnit: 'seconds' }
      case 'RETRY_LOGIC':
        return { maxRetries: 3, retryDelay: 1000 }
      case 'FALLBACK_IMPLEMENTATION':
        return { fallbackModel: 'gpt-3.5-turbo', fallbackProvider: 'openai' }
      case 'PARAMETER_TUNING':
        return { batchSize: 10, rateLimit: 100 }
      default:
        return {}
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

// Mock emit function
const createMockEmit = () => {
  const events: Array<{ topic: string; data: any }> = []
  
  const emit = async ({ topic, data }: { topic: string; data: any }) => {
    events.push({ topic, data })
  }
  
  return { emit, events }
}

/**
 * Property 8: Antibody Learning Cycle
 * For any successfully resolved incident, an antibody should be stored, 
 * and when the same incident signature occurs again, the antibody should be applied directly if confidence > 0.80
 */
describe('Antibody Learning Cycle Property Tests', () => {
  test('Property 8: Antibody Learning Cycle - successful resolution creates antibody', async () => {
    await fc.assert(
      fc.asyncProperty(bulkResumeCompletedArb, strategyTypeArb, async (resumeData, strategyType) => {
        // Arrange
        const state = new MockAntibodyState()
        const logger = createMockLogger()
        const { emit, events } = createMockEmit()
        
        // Pre-populate incident data with successful deployment
        const incident = {
          incidentId: resumeData.incidentId,
          signature: resumeData.signature,
          status: 'DEPLOYED',
          detectedAt: new Date(Date.now() - 300000).toISOString(), // 5 minutes ago
          resolvedAt: new Date().toISOString(),
          deployedStrategyId: `strategy-${Date.now()}`,
          errorType: 'RATE_LIMIT_ERROR'
        }
        await state.set('incidents', resumeData.signature, incident)
        
        // Set up deployed patch configuration
        state.setDeployedPatch(incident, strategyType)
        
        // Ensure high success rate for antibody creation
        const highSuccessData = {
          ...resumeData,
          successfulResumes: Math.max(Math.ceil(resumeData.totalWorkflows * 0.9), 1),
          failedResumes: Math.floor(resumeData.totalWorkflows * 0.1)
        }

        // Act - Execute antibody learner
        await antibodyLearnerHandler({
          data: highSuccessData,
          emit,
          logger,
          state
        })

        // Assert - Antibody should be created for successful resolution
        
        // Property: An antibody should be stored
        const antibodies = state.getAllAntibodies()
        expect(antibodies.length).toBe(1)
        
        const antibody = antibodies[0]
        expect(antibody.incidentSignature).toBe(resumeData.signature)
        expect(antibody.confidenceScore).toBeGreaterThan(0.7)
        expect(antibody.timesApplied).toBe(0)
        expect(antibody.successRate).toBe(1.0)
        expect(antibody.createdAt).toBeDefined()
        expect(antibody.lastUsedAt).toBeDefined()
        
        // Property: ANTIBODY_LEARNED event should be emitted
        const learnedEvents = events.filter(e => e.topic === 'antibody-learned')
        expect(learnedEvents).toHaveLength(1)
        
        const learnedEvent = learnedEvents[0]
        expect(learnedEvent.data.incidentId).toBe(resumeData.incidentId)
        expect(learnedEvent.data.signature).toBe(resumeData.signature)
        expect(learnedEvent.data.antibodyId).toBe(antibody.antibodyId)
        
        // Property: Incident should be updated with antibody information
        const updatedIncident = state.getIncident(resumeData.signature)
        expect(updatedIncident.learnedAntibodyId).toBe(antibody.antibodyId)
        expect(updatedIncident.antibodyCreatedAt).toBeDefined()
      }),
      { numRuns: 100 }
    )
  })

  test('Property 8: Antibody Learning Cycle - matching antibody is applied directly', async () => {
    await fc.assert(
      fc.asyncProperty(
        bulkPauseCompletedArb,
        fc.float({ min: 0.81, max: 0.95 }), // High confidence antibody
        async (pauseData, confidenceScore) => {
          // Arrange
          const state = new MockAntibodyState()
          const logger = createMockLogger()
          const { emit, events } = createMockEmit()
          
          // Pre-populate incident data
          const incident = {
            incidentId: pauseData.incidentId,
            signature: pauseData.signature,
            status: 'RACING',
            affectedWorkflowIds: ['workflow-1', 'workflow-2'],
            errorType: pauseData.errorType
          }
          await state.set('incidents', pauseData.signature, incident)
          
          // Pre-populate matching antibody with high confidence
          const antibody = {
            antibodyId: `antibody-${pauseData.signature}`,
            incidentSignature: pauseData.signature,
            strategyCode: JSON.stringify({ model: 'gpt-4', provider: 'openai' }),
            confidenceScore,
            timesApplied: 2,
            successRate: 0.9,
            avgRecoveryTimeMs: 30000,
            createdAt: new Date(Date.now() - 86400000).toISOString(), // 1 day ago
            lastUsedAt: new Date(Date.now() - 3600000).toISOString() // 1 hour ago
          }
          await state.set('antibodies', antibody.antibodyId, antibody)

          // Act - Execute antibody applicator
          await antibodyApplicatorHandler({
            data: pauseData,
            emit,
            logger,
            state
          })

          // Assert - Antibody should be applied directly
          
          // Property: ANTIBODY_APPLIED event should be emitted (not strategies-generated)
          const antibodyAppliedEvents = events.filter(e => e.topic === 'antibody-applied')
          const strategiesGeneratedEvents = events.filter(e => e.topic === 'strategies-generated')
          
          expect(antibodyAppliedEvents).toHaveLength(1)
          expect(strategiesGeneratedEvents).toHaveLength(0)
          
          const appliedEvent = antibodyAppliedEvents[0]
          expect(appliedEvent.data.incidentId).toBe(pauseData.incidentId)
          expect(appliedEvent.data.antibodyId).toBe(antibody.antibodyId)
          expect(appliedEvent.data.affectedWorkflowIds).toEqual(incident.affectedWorkflowIds)
          
          // Property: Incident should be resolved via antibody
          const updatedIncident = state.getIncident(pauseData.signature)
          expect(updatedIncident.status).toBe('RESOLVED')
          expect(updatedIncident.resolutionMethod).toBe('antibody')
          expect(updatedIncident.appliedAntibodyId).toBe(antibody.antibodyId)
          
          // Property: Antibody application should be recorded
          const applicationRecords = state.getGroupSize('antibody-applications')
          expect(applicationRecords).toBe(1)
        }
      ),
      { numRuns: 100 }
    )
  })

  test('Property 8: Antibody Learning Cycle - low confidence antibody falls back to strategy generation', async () => {
    await fc.assert(
      fc.asyncProperty(
        bulkPauseCompletedArb,
        fc.float({ min: 0.1, max: 0.79 }), // Low confidence antibody
        async (pauseData, confidenceScore) => {
          // Arrange
          const state = new MockAntibodyState()
          const logger = createMockLogger()
          const { emit, events } = createMockEmit()
          
          // Pre-populate incident data
          const incident = {
            incidentId: pauseData.incidentId,
            signature: pauseData.signature,
            status: 'RACING',
            affectedWorkflowIds: ['workflow-1', 'workflow-2'],
            errorType: pauseData.errorType
          }
          await state.set('incidents', pauseData.signature, incident)
          
          // Pre-populate matching antibody with low confidence
          const antibody = {
            antibodyId: `antibody-${pauseData.signature}`,
            incidentSignature: pauseData.signature,
            strategyCode: JSON.stringify({ model: 'gpt-4', provider: 'openai' }),
            confidenceScore,
            timesApplied: 5,
            successRate: 0.6,
            avgRecoveryTimeMs: 60000,
            createdAt: new Date(Date.now() - 86400000).toISOString(),
            lastUsedAt: new Date(Date.now() - 3600000).toISOString()
          }
          await state.set('antibodies', antibody.antibodyId, antibody)

          // Act - Execute antibody applicator
          await antibodyApplicatorHandler({
            data: pauseData,
            emit,
            logger,
            state
          })

          // Assert - Should fall back to strategy generation
          
          // Property: No ANTIBODY_APPLIED event should be emitted
          const antibodyAppliedEvents = events.filter(e => e.topic === 'antibody-applied')
          expect(antibodyAppliedEvents).toHaveLength(0)
          
          // Property: STRATEGIES_GENERATED event should be emitted as fallback
          const strategiesGeneratedEvents = events.filter(e => e.topic === 'strategies-generated')
          expect(strategiesGeneratedEvents).toHaveLength(1)
          
          const fallbackEvent = strategiesGeneratedEvents[0]
          expect(fallbackEvent.data.generationMethod).toBe('fallback_to_generation')
          expect(fallbackEvent.data.fallbackReason).toContain('confidence')
          expect(fallbackEvent.data.fallbackReason).toContain('below threshold')
          
          // Property: Incident should not be resolved yet
          const updatedIncident = state.getIncident(pauseData.signature)
          expect(updatedIncident.status).toBe('RACING') // Should remain in racing state
        }
      ),
      { numRuns: 100 }
    )
  })

  test('Property 8: Antibody Learning Cycle - antibody usage statistics are updated', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          antibodyId: fc.string().map(s => `antibody-${s}`),
          initialTimesApplied: fc.integer({ min: 0, max: 10 }),
          initialSuccessRate: fc.float({ min: 0.5, max: 1.0 }),
          wasSuccessful: fc.boolean(),
          recoveryTimeMs: fc.integer({ min: 1000, max: 300000 })
        }),
        async (testData) => {
          // Arrange
          const state = new MockAntibodyState()
          const logger = createMockLogger()
          const antibodyManager = new AntibodyManager(state, logger)
          
          // Create initial antibody
          const initialAntibody = {
            antibodyId: testData.antibodyId,
            incidentSignature: 'test-signature',
            strategyCode: '{"model": "gpt-4"}',
            confidenceScore: 0.85,
            timesApplied: testData.initialTimesApplied,
            successRate: testData.initialSuccessRate,
            avgRecoveryTimeMs: 30000,
            createdAt: new Date().toISOString(),
            lastUsedAt: new Date().toISOString()
          }
          await state.set('antibodies', testData.antibodyId, initialAntibody)

          // Act - Update antibody usage
          const updatedAntibody = await antibodyManager.updateAntibodyUsage(
            testData.antibodyId,
            testData.wasSuccessful,
            testData.recoveryTimeMs
          )

          // Assert - Usage statistics should be updated correctly
          
          // Property: Times applied should increment by 1
          expect(updatedAntibody.timesApplied).toBe(testData.initialTimesApplied + 1)
          
          // Property: Success rate should be recalculated correctly
          const expectedSuccesses = Math.round(testData.initialSuccessRate * testData.initialTimesApplied) + 
                                   (testData.wasSuccessful ? 1 : 0)
          const expectedSuccessRate = expectedSuccesses / (testData.initialTimesApplied + 1)
          expect(updatedAntibody.successRate).toBeCloseTo(expectedSuccessRate, 3)
          
          // Property: Average recovery time should be updated (weighted average)
          const expectedAvgRecovery = (
            (initialAntibody.avgRecoveryTimeMs * testData.initialTimesApplied) + testData.recoveryTimeMs
          ) / (testData.initialTimesApplied + 1)
          expect(updatedAntibody.avgRecoveryTimeMs).toBeCloseTo(expectedAvgRecovery, 1)
          
          // Property: Confidence score should be adjusted based on success
          if (testData.wasSuccessful && updatedAntibody.successRate > 0.9) {
            expect(updatedAntibody.confidenceScore).toBeGreaterThanOrEqual(initialAntibody.confidenceScore)
          }
          
          // Property: Last used timestamp should be updated
          expect(new Date(updatedAntibody.lastUsedAt).getTime()).toBeGreaterThan(
            new Date(initialAntibody.lastUsedAt).getTime()
          )
        }
      ),
      { numRuns: 100 }
    )
  })

  test('Property 8: Antibody Learning Cycle - no antibody created for low success rate', async () => {
    await fc.assert(
      fc.asyncProperty(
        bulkResumeCompletedArb.map(data => ({
          ...data,
          // Force low success rate
          successfulResumes: Math.floor(data.totalWorkflows * 0.5), // 50% success rate
          failedResumes: Math.ceil(data.totalWorkflows * 0.5)
        })),
        strategyTypeArb,
        async (resumeData, strategyType) => {
          // Arrange
          const state = new MockAntibodyState()
          const logger = createMockLogger()
          const { emit, events } = createMockEmit()
          
          // Pre-populate incident data
          const incident = {
            incidentId: resumeData.incidentId,
            signature: resumeData.signature,
            status: 'DEPLOYED',
            detectedAt: new Date(Date.now() - 300000).toISOString(),
            resolvedAt: new Date().toISOString(),
            deployedStrategyId: `strategy-${Date.now()}`,
            errorType: 'RATE_LIMIT_ERROR'
          }
          await state.set('incidents', resumeData.signature, incident)
          state.setDeployedPatch(incident, strategyType)

          // Act - Execute antibody learner with low success rate
          await antibodyLearnerHandler({
            data: resumeData,
            emit,
            logger,
            state
          })

          // Assert - No antibody should be created for low success rate
          
          // Property: No antibodies should be created
          const antibodies = state.getAllAntibodies()
          expect(antibodies.length).toBe(0)
          
          // Property: No ANTIBODY_LEARNED event should be emitted
          const learnedEvents = events.filter(e => e.topic === 'antibody-learned')
          expect(learnedEvents).toHaveLength(0)
          
          // Property: Incident should not have antibody information
          const updatedIncident = state.getIncident(resumeData.signature)
          expect(updatedIncident.learnedAntibodyId).toBeUndefined()
        }
      ),
      { numRuns: 100 }
    )
  })
})

// Export for test runner
export const runAntibodyLearningTests = () => {
  console.log('Running Antibody Learning Cycle Property Tests...')
  // Tests will be run by Jest/Vitest test runner
}