import fc from 'fast-check'
import { generateIncidentSignature, isValidIncidentSignature } from '../utils/incident-signature.js'
import { calculateFitnessScore, selectWinningStrategy } from '../utils/fitness-scoring.js'
import { estimateStepCost } from '../utils/cost-estimation.js'
import { arbitraries, testConfig, createPropertyTest } from './setup.js'
import type { SandboxResult } from '../types/strategy.js'

// Test incident signature generation
describe('Incident Signature Generation', () => {
  test('generates consistent signatures for same inputs', () => {
    fc.assert(
      createPropertyTest(
        'signature consistency',
        fc.record({
          stepName: arbitraries.stepName(),
          errorType: arbitraries.errorType(),
          workflowType: arbitraries.workflowType()
        }),
        ({ stepName, errorType, workflowType }) => {
          const sig1 = generateIncidentSignature(stepName, errorType, workflowType)
          const sig2 = generateIncidentSignature(stepName, errorType, workflowType)
          
          assertEqual(sig1, sig2, 'Signatures should be consistent')
          assertTrue(isValidIncidentSignature(sig1), 'Signature should be valid')
        }
      ),
      testConfig
    )
  })
  
  test('generates different signatures for different inputs', () => {
    fc.assert(
      createPropertyTest(
        'signature uniqueness',
        fc.record({
          step1: arbitraries.stepName(),
          step2: arbitraries.stepName(),
          errorType: arbitraries.errorType(),
          workflowType: arbitraries.workflowType()
        }),
        ({ step1, step2, errorType, workflowType }) => {
          fc.pre(step1 !== step2) // Only test when step names are different
          
          const sig1 = generateIncidentSignature(step1, errorType, workflowType)
          const sig2 = generateIncidentSignature(step2, errorType, workflowType)
          
          assertTrue(sig1 !== sig2, 'Different inputs should produce different signatures')
        }
      ),
      testConfig
    )
  })
})

// Test fitness scoring
describe('Fitness Scoring', () => {
  test('successful strategies score higher than failed ones', () => {
    fc.assert(
      createPropertyTest(
        'success bonus',
        fc.record({
          cost: arbitraries.cost(),
          duration: arbitraries.duration()
        }),
        ({ cost, duration }) => {
          const successScore = calculateFitnessScore('SUCCESS', cost, duration)
          const failureScore = calculateFitnessScore('FAILED', cost, duration)
          
          assertGreaterThan(successScore, failureScore, 'Success should score higher than failure')
          assertEqual(successScore - failureScore, 1000, 'Success bonus should be 1000')
        }
      ),
      testConfig
    )
  })
  
  test('lower cost results in higher score', () => {
    fc.assert(
      createPropertyTest(
        'cost penalty',
        fc.record({
          cost1: arbitraries.cost(),
          cost2: arbitraries.cost(),
          duration: arbitraries.duration()
        }),
        ({ cost1, cost2, duration }) => {
          fc.pre(cost1 < cost2) // Only test when cost1 is lower
          
          const score1 = calculateFitnessScore('SUCCESS', cost1, duration)
          const score2 = calculateFitnessScore('SUCCESS', cost2, duration)
          
          assertGreaterThan(score1, score2, 'Lower cost should result in higher score')
        }
      ),
      testConfig
    )
  })
})

// Test cost estimation
describe('Cost Estimation', () => {
  test('cost increases with token count', () => {
    fc.assert(
      createPropertyTest(
        'token cost scaling',
        fc.record({
          tokens1: arbitraries.tokens(),
          tokens2: arbitraries.tokens(),
          modelType: arbitraries.modelType(),
          duration: arbitraries.duration()
        }),
        ({ tokens1, tokens2, modelType, duration }) => {
          fc.pre(tokens1 < tokens2) // Only test when tokens1 is lower
          
          const cost1 = estimateStepCost(modelType, tokens1, tokens1 * 0.5, duration)
          const cost2 = estimateStepCost(modelType, tokens2, tokens2 * 0.5, duration)
          
          assertGreaterThan(cost2, cost1, 'Higher token count should result in higher cost')
        }
      ),
      testConfig
    )
  })
  
  test('cost is always positive', () => {
    fc.assert(
      createPropertyTest(
        'positive cost',
        fc.record({
          tokens: arbitraries.tokens(),
          modelType: arbitraries.modelType(),
          duration: arbitraries.duration()
        }),
        ({ tokens, modelType, duration }) => {
          const cost = estimateStepCost(modelType, tokens, tokens * 0.5, duration)
          assertGreaterThan(cost, 0, 'Cost should always be positive')
        }
      ),
      testConfig
    )
  })
})

// Simple assertion helpers
function assertEqual(actual: any, expected: any, message?: string) {
  if (actual !== expected) {
    throw new Error(message || `Expected ${actual} to equal ${expected}`)
  }
}

function assertGreaterThan(actual: number, expected: number, message?: string) {
  if (actual <= expected) {
    throw new Error(message || `Expected ${actual} to be greater than ${expected}`)
  }
}

function assertTrue(condition: boolean, message?: string) {
  if (!condition) {
    throw new Error(message || 'Expected condition to be true')
  }
}

// Mock test runner (since we don't have Jest setup yet)
function describe(name: string, fn: () => void) {
  console.log(`\n=== ${name} ===`)
  fn()
}

function test(name: string, fn: () => void) {
  console.log(`\nRunning: ${name}`)
  try {
    fn()
    console.log(`✓ ${name}`)
  } catch (error) {
    console.error(`✗ ${name}:`, error)
  }
}

// Run basic validation tests
console.log('Running basic utility validation...')

// Test signature generation
const sig1 = generateIncidentSignature('test-step', 'RATE_LIMIT_ERROR', 'test-workflow')
const sig2 = generateIncidentSignature('test-step', 'RATE_LIMIT_ERROR', 'test-workflow')
console.log('Signature consistency:', sig1 === sig2 ? '✓' : '✗')
console.log('Signature format:', isValidIncidentSignature(sig1) ? '✓' : '✗')

// Test fitness scoring
const score1 = calculateFitnessScore('SUCCESS', 1.0, 1000)
const score2 = calculateFitnessScore('FAILED', 1.0, 1000)
console.log('Success bonus:', score1 > score2 ? '✓' : '✗')

// Test cost estimation
const cost = estimateStepCost('gpt-4', 1000, 500, 30000)
console.log('Cost estimation:', cost > 0 ? '✓' : '✗')

console.log('\nBasic validation complete!')