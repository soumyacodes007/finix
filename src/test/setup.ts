import fc from 'fast-check'

// Configure fast-check for property-based testing
export const testConfig = {
  numRuns: 100, // Minimum 100 iterations as specified in design
  verbose: true,
  seed: 42 // For reproducible tests
}

// Custom arbitraries for AI Incident Commander types
export const arbitraries = {
  // Generate random workflow IDs
  workflowId: () => fc.string({ minLength: 8, maxLength: 32 }).map(s => `workflow-${s}`),
  
  // Generate random incident signatures (64-char hex)
  incidentSignature: () => fc.string({ minLength: 64, maxLength: 64 }).filter(s => /^[a-f0-9]+$/.test(s)),
  
  // Generate random error types
  errorType: () => fc.constantFrom('RATE_LIMIT_ERROR', 'TIMEOUT_ERROR', 'BUDGET_EXCEEDED'),
  
  // Generate random model types
  modelType: () => fc.constantFrom('gpt-4', 'gpt-3.5-turbo', 'claude-sonnet', 'claude-haiku'),
  
  // Generate random strategy types
  strategyType: () => fc.constantFrom('MODEL_SWAP', 'TIMEOUT', 'RETRY', 'FALLBACK', 'PARAMETER'),
  
  // Generate random costs (0 to 100 dollars)
  cost: () => fc.float({ min: 0, max: 100, noNaN: true }),
  
  // Generate random durations (1ms to 60s)
  duration: () => fc.integer({ min: 1, max: 60000 }),
  
  // Generate random token counts
  tokens: () => fc.integer({ min: 1, max: 10000 }),
  
  // Generate random confidence scores (0 to 1)
  confidence: () => fc.float({ min: 0, max: 1, noNaN: true }),
  
  // Generate random timestamps
  timestamp: () => fc.date().map(d => d.toISOString()),
  
  // Generate random step names
  stepName: () => fc.constantFrom('llm-call', 'data-processing', 'api-request', 'validation', 'transformation'),
  
  // Generate random workflow types
  workflowType: () => fc.constantFrom('research-agent', 'data-pipeline', 'content-generation', 'analysis-workflow')
}

// Helper function to create property test with standard config
export function createPropertyTest<T>(
  name: string,
  arbitrary: fc.Arbitrary<T>,
  predicate: (value: T) => boolean | void
) {
  return fc.property(arbitrary, predicate).beforeEach(() => {
    // Add test metadata for tracking
    console.log(`Running property test: ${name}`)
  })
}

// Test utilities for mocking Motia context
export const mockMotiaContext = {
  logger: {
    info: (message: string, data?: any) => console.log(`[INFO] ${message}`, data),
    error: (message: string, data?: any) => console.error(`[ERROR] ${message}`, data),
    warn: (message: string, data?: any) => console.warn(`[WARN] ${message}`, data)
  },
  
  state: {
    get: async (groupId: string, key: string) => null,
    set: async (groupId: string, key: string, value: any) => value,
    delete: async (groupId: string, key: string) => null,
    getGroup: async (groupId: string) => [],
    clear: async (groupId: string) => {}
  },
  
  emit: async (event: { topic: string; data: any }) => {
    console.log(`[EMIT] ${event.topic}`, event.data)
  },
  
  streams: {},
  
  traceId: 'test-trace-id'
}