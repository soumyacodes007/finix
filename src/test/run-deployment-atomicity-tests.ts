import * as fc from 'fast-check'
import { handler as patchDeployerHandler } from '../deployment/patch-deployer.step.js'

/**
 * Property-Based Tests for Deployment Atomicity
 * **Feature: ai-incident-commander, Property 7: Deployment Atomicity**
 * **Validates: Requirements 6.1, 6.2, 6.5**
 */

// Test data generators
const strategyIdArb = fc.string({ minLength: 10, maxLength: 30 }).map(s => `strategy-${s}`)
const incidentIdArb = fc.string({ minLength: 10, maxLength: 30 }).map(s => `incident-${s}`)
const signatureArb = fc.string({ minLength: 64, maxLength: 64 }).map(s => s.padEnd(64, '0'))
const workflowIdArb = fc.string({ minLength: 5, maxLength: 20 }).map(s => `workflow-${s}`)

const strategyTypeArb = fc.constantFrom(
  'MODEL_SWAP', 
  'TIMEOUT_ADJUSTMENT', 
  'RETRY_LOGIC', 
  'FALLBACK_IMPLEMENTATION', 
  'PARAMETER_TUNING'
)

const sandboxStatusArb = fc.constantFrom('SUCCESS', 'FAILED', 'TIMEOUT')

// Generate valid patch code based on strategy type
const patchCodeArb = fc.record({
  strategyType: strategyTypeArb
}).chain(({ strategyType }) => {
  switch (strategyType) {
    case 'MODEL_SWAP':
      return fc.record({
        model: fc.constantFrom('gpt-4', 'claude-sonnet', 'gpt-3.5-turbo'),
        provider: fc.constantFrom('openai', 'anthropic', 'groq'),
        apiKey: fc.constant('${env.API_KEY}'),
        maxTokens: fc.integer({ min: 1000, max: 8000 }),
        temperature: fc.float({ min: 0, max: 1 })
      }).map(config => JSON.stringify(config))
      
    case 'TIMEOUT_ADJUSTMENT':
      return fc.record({
        timeout: fc.integer({ min: 5, max: 300 }),
        timeoutUnit: fc.constant('seconds'),
        retryOnTimeout: fc.boolean()
      }).map(config => JSON.stringify(config))
      
    case 'RETRY_LOGIC':
      return fc.record({
        maxRetries: fc.integer({ min: 1, max: 10 }),
        retryDelay: fc.integer({ min: 100, max: 5000 }),
        backoffMultiplier: fc.float({ min: 1, max: 3 }),
        maxRetryDelay: fc.integer({ min: 10000, max: 60000 })
      }).map(config => JSON.stringify(config))
      
    case 'FALLBACK_IMPLEMENTATION':
      return fc.record({
        fallbackModel: fc.constantFrom('gpt-3.5-turbo', 'claude-haiku'),
        fallbackProvider: fc.constantFrom('openai', 'anthropic'),
        fallbackTimeout: fc.integer({ min: 10, max: 60 }),
        fallbackOnErrors: fc.constant(['RATE_LIMIT_ERROR', 'TIMEOUT_ERROR'])
      }).map(config => JSON.stringify(config))
      
    case 'PARAMETER_TUNING':
      return fc.record({
        batchSize: fc.integer({ min: 1, max: 100 }),
        rateLimit: fc.integer({ min: 1, max: 1000 }),
        concurrency: fc.integer({ min: 1, max: 10 }),
        queueSize: fc.integer({ min: 10, max: 1000 })
      }).map(config => JSON.stringify(config))
      
    default:
      return fc.constant('{}')
  }
})

const winnerSelectedEventArb = fc.record({
  incidentId: incidentIdArb,
  signature: signatureArb,
  winningStrategy: fc.record({
    strategyId: strategyIdArb,
    patchCode: patchCodeArb,
    fitnessScore: fc.float({ min: 0, max: 1000 }),
    status: fc.constant('SUCCESS'), // Only successful strategies should win
    durationMs: fc.integer({ min: 100, max: 30000 }),
    costIncurred: fc.float({ min: 0.01, max: 10.0 })
  }),
  allResults: fc.array(fc.record({
    sandboxId: fc.string().map(s => `sandbox-${s}`),
    strategyId: strategyIdArb,
    status: sandboxStatusArb,
    durationMs: fc.integer({ min: 100, max: 60000 }),
    costIncurred: fc.float({ min: 0.01, max: 10.0 }),
    fitnessScore: fc.float({ min: -100, max: 1000 }),
    errorMessage: fc.option(fc.string()),
    completedAt: fc.date().map(d => d.toISOString())
  }), { minLength: 5, maxLength: 5 }),
  racingDurationMs: fc.integer({ min: 1000, max: 60000 }),
  selectedAt: fc.date().map(d => d.toISOString())
})

// Mock state management with atomicity tracking
class MockAtomicState {
  private data = new Map<string, Map<string, any>>()
  private operations: Array<{ operation: string; group: string; key: string; value?: any }> = []
  private shouldFailDeployment = false
  private failurePoint: 'patch-application' | 'metadata-storage' | null = null

  // Configure failure scenarios for testing
  setFailureScenario(shouldFail: boolean, failurePoint?: 'patch-application' | 'metadata-storage') {
    this.shouldFailDeployment = shouldFail
    this.failurePoint = failurePoint || null
  }

  async get(group: string, key: string): Promise<any> {
    this.operations.push({ operation: 'get', group, key })
    return this.data.get(group)?.get(key)
  }

  async set(group: string, key: string, value: any): Promise<void> {
    this.operations.push({ operation: 'set', group, key, value })
    
    // Simulate failure at metadata storage point
    if (this.shouldFailDeployment && this.failurePoint === 'metadata-storage' && group === 'deployed-patches') {
      throw new Error('Simulated metadata storage failure')
    }
    
    if (!this.data.has(group)) {
      this.data.set(group, new Map())
    }
    this.data.get(group)!.set(key, value)
  }

  async delete(group: string, key: string): Promise<void> {
    this.operations.push({ operation: 'delete', group, key })
    this.data.get(group)?.delete(key)
  }

  // Test utilities
  getOperations() {
    return [...this.operations]
  }

  clearOperations() {
    this.operations = []
  }

  hasGroup(group: string): boolean {
    return this.data.has(group) && this.data.get(group)!.size > 0
  }

  getGroupSize(group: string): number {
    return this.data.get(group)?.size || 0
  }

  getAllData(): Map<string, Map<string, any>> {
    return new Map(this.data)
  }

  // Simulate patch application failure
  simulatePatchFailure() {
    this.shouldFailDeployment = true
    this.failurePoint = 'patch-application'
  }
}

// Mock logger that captures log entries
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

// Mock emit function that captures events
const createMockEmit = () => {
  const events: Array<{ topic: string; data: any }> = []
  
  const emit = async ({ topic, data }: { topic: string; data: any }) => {
    events.push({ topic, data })
  }
  
  return { emit, events }
}

/**
 * Property 7: Deployment Atomicity
 * For any winning strategy, either the patch is successfully applied to production 
 * and all affected workflows resume, or no changes are made and escalation occurs
 */
describe('Deployment Atomicity Property Tests', () => {
  test('Property 7: Deployment Atomicity - successful deployment applies all changes', async () => {
    await fc.assert(
      fc.asyncProperty(winnerSelectedEventArb, async (eventData) => {
        // Arrange
        const state = new MockAtomicState()
        const logger = createMockLogger()
        const { emit, events } = createMockEmit()
        
        // Pre-populate incident data
        const incident = {
          incidentId: eventData.incidentId,
          signature: eventData.signature,
          status: 'RACING',
          affectedWorkflowIds: ['workflow-1', 'workflow-2', 'workflow-3']
        }
        await state.set('incidents', eventData.signature, incident)

        // Act - Execute patch deployer
        await patchDeployerHandler({
          data: eventData,
          emit,
          logger,
          state
        })

        // Assert - All changes should be applied atomically
        
        // Property: Incident status should be updated to DEPLOYED
        const updatedIncident = await state.get('incidents', eventData.signature)
        expect(updatedIncident.status).toBe('DEPLOYED')
        expect(updatedIncident.deployedStrategyId).toBe(eventData.winningStrategy.strategyId)
        expect(updatedIncident.deployedAt).toBeDefined()
        
        // Property: Patch metadata should be stored with immune_system_generated marker
        const deployedPatches = state.getGroupSize('deployed-patches')
        expect(deployedPatches).toBe(1)
        
        // Property: Step configuration should be applied
        const stepConfigurations = state.getGroupSize('step-configurations')
        expect(stepConfigurations).toBe(1)
        
        // Property: PATCH_DEPLOYED event should be emitted
        const patchDeployedEvents = events.filter(e => e.topic === 'patch-deployed')
        expect(patchDeployedEvents).toHaveLength(1)
        
        const patchEvent = patchDeployedEvents[0]
        expect(patchEvent.data.incidentId).toBe(eventData.incidentId)
        expect(patchEvent.data.strategyId).toBe(eventData.winningStrategy.strategyId)
        expect(patchEvent.data.patchDetails.source).toBe('immune_system_generated')
        
        // Property: No escalation events should be emitted on success
        const escalationEvents = events.filter(e => e.topic === 'escalate-to-human')
        expect(escalationEvents).toHaveLength(0)
      }),
      { numRuns: 100 }
    )
  })

  test('Property 7: Deployment Atomicity - failed deployment makes no changes and escalates', async () => {
    await fc.assert(
      fc.asyncProperty(winnerSelectedEventArb, async (eventData) => {
        // Arrange
        const state = new MockAtomicState()
        const logger = createMockLogger()
        const { emit, events } = createMockEmit()
        
        // Configure state to fail during patch application
        state.simulatePatchFailure()
        
        // Pre-populate incident data
        const incident = {
          incidentId: eventData.incidentId,
          signature: eventData.signature,
          status: 'RACING',
          affectedWorkflowIds: ['workflow-1', 'workflow-2']
        }
        await state.set('incidents', eventData.signature, incident)

        // Act - Execute patch deployer (should fail)
        await patchDeployerHandler({
          data: eventData,
          emit,
          logger,
          state
        })

        // Assert - No changes should be made on failure
        
        // Property: Incident status should be ESCALATED on failure
        const updatedIncident = await state.get('incidents', eventData.signature)
        expect(updatedIncident.status).toBe('ESCALATED')
        expect(updatedIncident.escalationReason).toBe('Patch deployment failed')
        
        // Property: No patch metadata should be stored on failure
        const deployedPatches = state.getGroupSize('deployed-patches')
        expect(deployedPatches).toBe(0)
        
        // Property: No step configurations should be applied on failure
        const stepConfigurations = state.getGroupSize('step-configurations')
        expect(stepConfigurations).toBe(0)
        
        // Property: No PATCH_DEPLOYED event should be emitted on failure
        const patchDeployedEvents = events.filter(e => e.topic === 'patch-deployed')
        expect(patchDeployedEvents).toHaveLength(0)
        
        // Property: ESCALATE_TO_HUMAN event should be emitted on failure
        const escalationEvents = events.filter(e => e.topic === 'escalate-to-human')
        expect(escalationEvents).toHaveLength(1)
        
        const escalationEvent = escalationEvents[0]
        expect(escalationEvent.data.incidentId).toBe(eventData.incidentId)
        expect(escalationEvent.data.reason).toBe('Patch deployment failed')
        expect(escalationEvent.data.phase).toBe('deployment')
      }),
      { numRuns: 100 }
    )
  })

  test('Property 7: Deployment Atomicity - failed strategies are rejected', async () => {
    await fc.assert(
      fc.asyncProperty(
        winnerSelectedEventArb.map(data => ({
          ...data,
          winningStrategy: {
            ...data.winningStrategy,
            status: fc.sample(fc.constantFrom('FAILED', 'TIMEOUT'), 1)[0] as 'FAILED' | 'TIMEOUT'
          }
        })),
        async (eventData) => {
          // Arrange
          const state = new MockAtomicState()
          const logger = createMockLogger()
          const { emit, events } = createMockEmit()
          
          // Pre-populate incident data
          const incident = {
            incidentId: eventData.incidentId,
            signature: eventData.signature,
            status: 'RACING'
          }
          await state.set('incidents', eventData.signature, incident)

          // Act - Execute patch deployer with failed strategy
          await patchDeployerHandler({
            data: eventData,
            emit,
            logger,
            state
          })

          // Assert - Failed strategies should be rejected
          
          // Property: Failed strategies should not be deployed
          const deployedPatches = state.getGroupSize('deployed-patches')
          expect(deployedPatches).toBe(0)
          
          // Property: Incident should be escalated for failed strategies
          const updatedIncident = await state.get('incidents', eventData.signature)
          expect(updatedIncident.status).toBe('ESCALATED')
          
          // Property: Escalation event should be emitted
          const escalationEvents = events.filter(e => e.topic === 'escalate-to-human')
          expect(escalationEvents).toHaveLength(1)
          
          // Property: No patch deployed event should be emitted
          const patchDeployedEvents = events.filter(e => e.topic === 'patch-deployed')
          expect(patchDeployedEvents).toHaveLength(0)
        }
      ),
      { numRuns: 100 }
    )
  })

  test('Property 7: Deployment Atomicity - patch metadata contains required fields', async () => {
    await fc.assert(
      fc.asyncProperty(winnerSelectedEventArb, async (eventData) => {
        // Arrange
        const state = new MockAtomicState()
        const logger = createMockLogger()
        const { emit } = createMockEmit()
        
        // Pre-populate incident data
        const incident = {
          incidentId: eventData.incidentId,
          signature: eventData.signature,
          status: 'RACING',
          affectedWorkflowIds: ['workflow-1', 'workflow-2']
        }
        await state.set('incidents', eventData.signature, incident)

        // Act
        await patchDeployerHandler({
          data: eventData,
          emit,
          logger,
          state
        })

        // Assert - Patch metadata should contain all required fields
        const allData = state.getAllData()
        const deployedPatches = allData.get('deployed-patches')
        
        if (deployedPatches && deployedPatches.size > 0) {
          const patchMetadata = Array.from(deployedPatches.values())[0]
          
          // Property: Patch metadata must contain required fields
          expect(patchMetadata.patchId).toBeDefined()
          expect(patchMetadata.incidentId).toBe(eventData.incidentId)
          expect(patchMetadata.signature).toBe(eventData.signature)
          expect(patchMetadata.strategyId).toBe(eventData.winningStrategy.strategyId)
          expect(patchMetadata.source).toBe('immune_system_generated')
          expect(patchMetadata.deployedAt).toBeDefined()
          expect(patchMetadata.fitnessScore).toBe(eventData.winningStrategy.fitnessScore)
          expect(patchMetadata.patchType).toBeDefined()
          expect(patchMetadata.appliedConfiguration).toBeDefined()
        }
      }),
      { numRuns: 100 }
    )
  })

  test('Property 7: Deployment Atomicity - configuration changes match strategy type', async () => {
    await fc.assert(
      fc.asyncProperty(winnerSelectedEventArb, async (eventData) => {
        // Arrange
        const state = new MockAtomicState()
        const logger = createMockLogger()
        const { emit } = createMockEmit()
        
        // Pre-populate incident data
        const incident = {
          incidentId: eventData.incidentId,
          signature: eventData.signature,
          status: 'RACING'
        }
        await state.set('incidents', eventData.signature, incident)

        // Act
        await patchDeployerHandler({
          data: eventData,
          emit,
          logger,
          state
        })

        // Assert - Configuration changes should match the patch content
        const allData = state.getAllData()
        const stepConfigurations = allData.get('step-configurations')
        
        if (stepConfigurations && stepConfigurations.size > 0) {
          const config = Array.from(stepConfigurations.values())[0]
          const patchData = JSON.parse(eventData.winningStrategy.patchCode)
          
          // Property: Configuration type should match patch content
          if (patchData.model && patchData.provider) {
            expect(config.type).toBe('MODEL_SWAP')
            expect(config.configuration.model).toBe(patchData.model)
            expect(config.configuration.provider).toBe(patchData.provider)
          } else if (patchData.timeout !== undefined) {
            expect(config.type).toBe('TIMEOUT_ADJUSTMENT')
            expect(config.configuration.timeout).toBe(patchData.timeout)
          } else if (patchData.maxRetries !== undefined) {
            expect(config.type).toBe('RETRY_LOGIC')
            expect(config.configuration.maxRetries).toBe(patchData.maxRetries)
          } else if (patchData.fallbackModel) {
            expect(config.type).toBe('FALLBACK_IMPLEMENTATION')
            expect(config.configuration.fallbackModel).toBe(patchData.fallbackModel)
          } else if (patchData.batchSize !== undefined) {
            expect(config.type).toBe('PARAMETER_TUNING')
            expect(config.configuration.batchSize).toBe(patchData.batchSize)
          }
          
          // Property: Configuration should be marked with incident signature
          expect(config.incidentSignature).toBe(eventData.signature)
          expect(config.appliedAt).toBeDefined()
        }
      }),
      { numRuns: 100 }
    )
  })
})

// Export for test runner
export const runDeploymentAtomicityTests = () => {
  console.log('Running Deployment Atomicity Property Tests...')
  // Tests will be run by Jest/Vitest test runner
}