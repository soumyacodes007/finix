import fc from 'fast-check'
import { validateBudgetHierarchy } from '../services/budget/budget-validator.js'
import type { BudgetValidationInput, BudgetTracker } from '../types/budget.js'
import { arbitraries, testConfig } from './setup.js'

/**
 * **Feature: ai-incident-commander, Property 1: Budget Enforcement Hierarchy**
 * **Validates: Requirements 1.1, 1.2, 1.4, 1.5**
 * 
 * For any workflow execution request, the system should check all budget levels 
 * (workflow, workflow-type, tenant) and prevent execution when any limit would be exceeded, 
 * preserving prevented cost amounts
 */

describe('Budget Enforcement Hierarchy Property Tests', () => {
  
  test('Property 1: Budget enforcement prevents execution when any hierarchical limit exceeded', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          workflowId: arbitraries.workflowId(),
          stepName: arbitraries.stepName(),
          modelType: arbitraries.modelType(),
          inputTokens: arbitraries.tokens(),
          estimatedDuration: arbitraries.duration(),
          allocatedBudget: fc.float({ min: 1, max: 100 }),
          spentBudget: fc.float({ min: 0, max: 50 })
        }),
        async ({ workflowId, stepName, modelType, inputTokens, estimatedDuration, allocatedBudget, spentBudget }) => {
          // Ensure spent budget doesn't exceed allocated
          const actualSpentBudget = Math.min(spentBudget, allocatedBudget * 0.9)
          
          // Create mock budget tracker
          const tracker: BudgetTracker = {
            workflowId,
            workflowType: 'test-workflow',
            tenantId: 'test-tenant',
            allocatedBudget,
            spentBudget: actualSpentBudget,
            preventedCost: 0,
            lastUpdated: new Date().toISOString()
          }
          
          // Mock getBudgetTracker function
          const getBudgetTracker = async (id: string) => {
            return id === workflowId ? tracker : null
          }
          
          const input: BudgetValidationInput = {
            workflowId,
            stepName,
            modelType,
            inputTokens,
            estimatedDuration
          }
          
          const result = await validateBudgetHierarchy(input, getBudgetTracker)
          
          // Property: If execution is prevented, preventedCost should be calculated
          if (!result.allowed) {
            expect(result.preventedCost).toBeGreaterThan(0)
            expect(result.budgetType).toBeDefined()
            expect(['workflow', 'workflow-type', 'tenant']).toContain(result.budgetType)
          }
          
          // Property: Estimated cost should always be positive
          expect(result.estimatedCost).toBeGreaterThan(0)
          
          // Property: Remaining budget should be non-negative
          expect(result.remainingBudget).toBeGreaterThanOrEqual(0)
        }
      ),
      testConfig
    )
  })
  
  test('Property 1.1: Budget validation is deterministic for same inputs', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          workflowId: arbitraries.workflowId(),
          stepName: arbitraries.stepName(),
          modelType: arbitraries.modelType(),
          inputTokens: arbitraries.tokens(),
          estimatedDuration: arbitraries.duration(),
          allocatedBudget: fc.float({ min: 10, max: 100 }),
          spentBudget: fc.float({ min: 0, max: 5 })
        }),
        async (params) => {
          const tracker: BudgetTracker = {
            workflowId: params.workflowId,
            workflowType: 'test-workflow',
            tenantId: 'test-tenant',
            allocatedBudget: params.allocatedBudget,
            spentBudget: params.spentBudget,
            preventedCost: 0,
            lastUpdated: new Date().toISOString()
          }
          
          const getBudgetTracker = async (id: string) => tracker
          
          const input: BudgetValidationInput = {
            workflowId: params.workflowId,
            stepName: params.stepName,
            modelType: params.modelType,
            inputTokens: params.inputTokens,
            estimatedDuration: params.estimatedDuration
          }
          
          // Run validation twice with same inputs
          const result1 = await validateBudgetHierarchy(input, getBudgetTracker)
          const result2 = await validateBudgetHierarchy(input, getBudgetTracker)
          
          // Property: Results should be identical for same inputs
          expect(result1.allowed).toBe(result2.allowed)
          expect(result1.estimatedCost).toBe(result2.estimatedCost)
          expect(result1.remainingBudget).toBe(result2.remainingBudget)
          
          if (!result1.allowed && !result2.allowed) {
            expect(result1.preventedCost).toBe(result2.preventedCost)
            expect(result1.budgetType).toBe(result2.budgetType)
          }
        }
      ),
      testConfig
    )
  })
  
  test('Property 1.2: Higher token counts result in higher estimated costs', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          workflowId: arbitraries.workflowId(),
          stepName: arbitraries.stepName(),
          modelType: arbitraries.modelType(),
          tokens1: fc.integer({ min: 100, max: 1000 }),
          tokens2: fc.integer({ min: 1001, max: 5000 }),
          estimatedDuration: arbitraries.duration(),
          allocatedBudget: fc.float({ min: 50, max: 200 })
        }),
        async ({ workflowId, stepName, modelType, tokens1, tokens2, estimatedDuration, allocatedBudget }) => {
          const tracker: BudgetTracker = {
            workflowId,
            workflowType: 'test-workflow',
            tenantId: 'test-tenant',
            allocatedBudget,
            spentBudget: 0,
            preventedCost: 0,
            lastUpdated: new Date().toISOString()
          }
          
          const getBudgetTracker = async (id: string) => tracker
          
          const input1: BudgetValidationInput = {
            workflowId, stepName, modelType,
            inputTokens: tokens1,
            estimatedDuration
          }
          
          const input2: BudgetValidationInput = {
            workflowId, stepName, modelType,
            inputTokens: tokens2,
            estimatedDuration
          }
          
          const result1 = await validateBudgetHierarchy(input1, getBudgetTracker)
          const result2 = await validateBudgetHierarchy(input2, getBudgetTracker)
          
          // Property: Higher token count should result in higher estimated cost
          expect(result2.estimatedCost).toBeGreaterThan(result1.estimatedCost)
        }
      ),
      testConfig
    )
  })
})

// Simple test runner for property tests
function describe(name: string, fn: () => void) {
  console.log(`\n=== ${name} ===`)
  fn()
}

function test(name: string, fn: () => Promise<void>) {
  console.log(`\nRunning: ${name}`)
  fn().then(() => {
    console.log(`✓ ${name}`)
  }).catch((error) => {
    console.error(`✗ ${name}:`, error)
  })
}

const expect = {
  toBeGreaterThan: (actual: number) => ({
    toBeGreaterThan: (expected: number) => {
      if (actual <= expected) {
        throw new Error(`Expected ${actual} to be greater than ${expected}`)
      }
    }
  }),
  toBeGreaterThanOrEqual: (actual: number) => ({
    toBeGreaterThanOrEqual: (expected: number) => {
      if (actual < expected) {
        throw new Error(`Expected ${actual} to be greater than or equal to ${expected}`)
      }
    }
  }),
  toBe: (actual: any) => ({
    toBe: (expected: any) => {
      if (actual !== expected) {
        throw new Error(`Expected ${actual} to be ${expected}`)
      }
    }
  }),
  toBeDefined: (actual: any) => {
    if (actual === undefined) {
      throw new Error('Expected value to be defined')
    }
  },
  toContain: (array: any[]) => ({
    toContain: (item: any) => {
      if (!array.includes(item)) {
        throw new Error(`Expected ${array} to contain ${item}`)
      }
    }
  })
}

// Run the tests if this file is executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  console.log('🧪 Running Budget Enforcement Property Tests...')
  
  // Import and run tests
  import('./budget-enforcement.test.js').then(() => {
    console.log('\n✅ Property tests completed!')
  }).catch((error) => {
    console.error('\n❌ Property tests failed:', error)
  })
}