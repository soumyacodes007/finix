import * as fc from 'fast-check'
import { GroqService } from '../services/llm/groq-service'
import { handler as strategyGeneratorHandler } from '../repair/strategy-generator.step'
import type { RepairStrategy, StrategyType } from '../types/repair-strategy'

/**
 * Property-Based Tests for Strategy Generation Completeness
 * **Feature: ai-incident-commander, Property 5: Strategy Generation Completeness**
 * **Validates: Requirements 4.1, 4.2, 4.3**
 */

// Test data generators
const errorTypeArb = fc.constantFrom('RATE_LIMIT_ERROR', 'TIMEOUT_ERROR', 'BUDGET_EXCEEDED')
const incidentIdArb = fc.string({ minLength: 10, maxLength: 30 }).map(s => `incident-${s}`)
const signatureArb = fc.string({ minLength: 64, maxLength: 64 }).map(s => s.padEnd(64, '0'))

const bulkPauseEventArb = fc.record({
  incidentId: incidentIdArb,
  signature: signatureArb,
  totalWorkflows: fc.integer({ min: 1, max: 20 }),
  successfulPauses: fc.integer({ min: 1, max: 20 }),
  failedPauses: fc.integer({ min: 0, max: 5 }),
  errorType: errorTypeArb,
  errorDetails: fc.string({ minLength: 20, maxLength: 200 }),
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

  getGeneratedStrategies(): RepairStrategy[] {
    const strategies = this.data.get('repair-strategies')
    return strategies ? Array.from(strategies.values()) : []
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

// Mock Groq service for testing
class MockGroqService extends GroqService {
  constructor() {
    super('mock-api-key')
  }

  async generateRepairStrategies(
    incidentId: string,
    errorType: string,
    errorDetails: string,
    affectedStepCode?: string
  ): Promise<RepairStrategy[]> {
    // Generate exactly 5 diverse strategies as required
    const strategyTypes: StrategyType[] = [
      'MODEL_SWAP',
      'TIMEOUT_ADJUSTMENT',
      'RETRY_LOGIC', 
      'FALLBACK_IMPLEMENTATION',
      'PARAMETER_TUNING'
    ]

    return strategyTypes.map((type, index) => ({
      strategyId: `strategy-${incidentId}-${Date.now()}-${index + 1}`,
      incidentId,
      type,
      description: `Mock ${type} strategy for ${errorType}`,
      patchCode: this.generateMockPatchCode(type),
      generationMethod: 'llm' as const,
      confidence: 0.7 + (index * 0.05), // Vary confidence scores
      estimatedCost: 10 + (index * 5),
      estimatedDuration: 100 + (index * 50),
      createdAt: new Date().toISOString()
    }))
  }

  private generateMockPatchCode(type: StrategyType): string {
    switch (type) {
      case 'MODEL_SWAP':
        return JSON.stringify({ model: 'gpt-4', provider: 'openai' })
      case 'TIMEOUT_ADJUSTMENT':
        return JSON.stringify({ timeout: 30000, retryTimeout: 5000 })
      case 'RETRY_LOGIC':
        return JSON.stringify({ maxRetries: 3, backoffMultiplier: 2 })
      case 'FALLBACK_IMPLEMENTATION':
        return JSON.stringify({ fallbackModel: 'gpt-3.5-turbo', gracefulDegradation: true })
      case 'PARAMETER_TUNING':
        return JSON.stringify({ batchSize: 10, rateLimit: 100 })
      default:
        return JSON.stringify({ patch: 'generic' })
    }
  }
}

/**
 * Property 5: Strategy Generation Completeness
 * For any detected incident, exactly 5 diverse repair strategies should be generated,
 * each being executable code covering different approach types
 */
describe('Strategy Generation Completeness Property Tests', () => {
  test('Property 5: Strategy Generation Completeness - exactly 5 diverse strategies generated', async () => {
    await fc.assert(
      fc.asyncProperty(bulkPauseEventArb, async (eventData) => {
        // Arrange
        const state = new MockState()
        const { emit, events } = createMockEmit()
        
        // Pre-populate incident data
        await state.set('incidents', eventData.signature, {
          incidentId: eventData.incidentId,
          signature: eventData.signature,
          status: 'DETECTED',
          affectedWorkflowType: 'test-workflow'
        })

        // Mock the Groq service in the handler
        const originalGroqService = GroqService
        const mockGroqService = new MockGroqService()

        // Act - Execute strategy generator (with mocked LLM)
        await strategyGeneratorHandler({
          data: eventData,
          emit,
          logger: mockLogger,
          state
        })

        // Assert - Exactly 5 strategies should be generated
        const generatedStrategies = state.getGeneratedStrategies()
        
        // Property: Exactly 5 strategies generated (Requirement 4.1)
        expect(generatedStrategies).toHaveLength(5)
        
        // Property: All required strategy types present (Requirement 4.2)
        const requiredTypes: StrategyType[] = [
          'MODEL_SWAP',
          'TIMEOUT_ADJUSTMENT',
          'RETRY_LOGIC',
          'FALLBACK_IMPLEMENTATION', 
          'PARAMETER_TUNING'
        ]
        
        const generatedTypes = generatedStrategies.map(s => s.type)
        for (const requiredType of requiredTypes) {
          expect(generatedTypes).toContain(requiredType)
        }
        
        // Property: No duplicate strategy types (diversity requirement)
        const uniqueTypes = new Set(generatedTypes)
        expect(uniqueTypes.size).toBe(5)
        
        // Property: All strategies have executable code (Requirement 4.3)
        for (const strategy of generatedStrategies) {
          expect(strategy.patchCode).toBeTruthy()
          expect(strategy.patchCode.trim().length).toBeGreaterThan(0)
          
          // Should be valid JSON or executable code
          if (strategy.patchCode.trim().startsWith('{')) {
            expect(() => JSON.parse(strategy.patchCode)).not.toThrow()
          }
        }
        
        // Property: STRATEGIES_GENERATED event emitted (Requirement 4.4)
        const strategyEvents = events.filter(e => e.topic === 'strategies-generated')
        expect(strategyEvents).toHaveLength(1)
        
        const strategyEvent = strategyEvents[0]
        expect(strategyEvent.data.incidentId).toBe(eventData.incidentId)
        expect(strategyEvent.data.totalStrategies).toBe(5)
        expect(strategyEvent.data.strategies).toHaveLength(5)
      }),
      { numRuns: 50 } // Reduced runs since we're mocking LLM calls
    )
  })

  test('Property 5: Strategy Generation Completeness - strategy validation requirements', async () => {
    await fc.assert(
      fc.asyncProperty(bulkPauseEventArb, async (eventData) => {
        // Arrange
        const state = new MockState()
        const { emit } = createMockEmit()
        
        await state.set('incidents', eventData.signature, {
          incidentId: eventData.incidentId,
          signature: eventData.signature,
          status: 'DETECTED',
          affectedWorkflowType: 'test-workflow'
        })

        // Act
        await strategyGeneratorHandler({
          data: eventData,
          emit,
          logger: mockLogger,
          state
        })

        // Assert - All strategies meet validation requirements
        const generatedStrategies = state.getGeneratedStrategies()
        
        for (const strategy of generatedStrategies) {
          // Property: Each strategy has required fields
          expect(strategy.strategyId).toBeTruthy()
          expect(strategy.incidentId).toBe(eventData.incidentId)
          expect(strategy.type).toBeTruthy()
          expect(strategy.description).toBeTruthy()
          expect(strategy.patchCode).toBeTruthy()
          expect(strategy.generationMethod).toBe('llm')
          expect(strategy.confidence).toBeGreaterThanOrEqual(0)
          expect(strategy.confidence).toBeLessThanOrEqual(1)
          expect(strategy.createdAt).toBeTruthy()
          
          // Property: Strategy type matches patch code content
          const groqService = new MockGroqService()
          expect(groqService.validateStrategy(strategy)).toBe(true)
        }
      }),
      { numRuns: 30 }
    )
  })

  test('Property 5: Strategy Generation Completeness - incident status progression', async () => {
    await fc.assert(
      fc.asyncProperty(bulkPauseEventArb, async (eventData) => {
        // Arrange
        const state = new MockState()
        const { emit } = createMockEmit()
        
        // Pre-populate incident with initial status
        await state.set('incidents', eventData.signature, {
          incidentId: eventData.incidentId,
          signature: eventData.signature,
          status: 'DETECTED',
          affectedWorkflowType: 'test-workflow'
        })

        // Act
        await strategyGeneratorHandler({
          data: eventData,
          emit,
          logger: mockLogger,
          state
        })

        // Assert - Incident status should progress correctly
        const updatedIncident = await state.get('incidents', eventData.signature)
        
        // Property: Incident status progresses from DETECTED to RACING
        expect(updatedIncident.status).toBe('RACING')
        expect(updatedIncident.strategiesTested).toBe(5)
        expect(updatedIncident.generatedAt).toBeTruthy()
      }),
      { numRuns: 30 }
    )
  })
})

// Export for test runner
export const runStrategyGenerationTests = () => {
  console.log('Running Strategy Generation Completeness Property Tests...')
  // Tests will be run by Jest/Vitest test runner
}