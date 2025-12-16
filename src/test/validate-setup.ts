// Simple validation script to test our core utilities
import { generateIncidentSignature, isValidIncidentSignature } from '../utils/incident-signature.js'
import { calculateFitnessScore, selectWinningStrategy } from '../utils/fitness-scoring.js'
import { estimateStepCost } from '../utils/cost-estimation.js'
import type { SandboxResult } from '../types/strategy.js'

console.log('🧪 Validating AI Incident Commander setup...\n')

// Test 1: Incident Signature Generation
console.log('1. Testing incident signature generation...')
const sig1 = generateIncidentSignature('llm-call', 'RATE_LIMIT_ERROR', 'research-agent')
const sig2 = generateIncidentSignature('llm-call', 'RATE_LIMIT_ERROR', 'research-agent')
const sig3 = generateIncidentSignature('data-processing', 'RATE_LIMIT_ERROR', 'research-agent')

console.log(`   Signature 1: ${sig1.substring(0, 16)}...`)
console.log(`   Signature 2: ${sig2.substring(0, 16)}...`)
console.log(`   Signature 3: ${sig3.substring(0, 16)}...`)
console.log(`   ✓ Consistency: ${sig1 === sig2 ? 'PASS' : 'FAIL'}`)
console.log(`   ✓ Uniqueness: ${sig1 !== sig3 ? 'PASS' : 'FAIL'}`)
console.log(`   ✓ Format: ${isValidIncidentSignature(sig1) ? 'PASS' : 'FAIL'}`)

// Test 2: Fitness Scoring
console.log('\n2. Testing fitness scoring...')
const successScore = calculateFitnessScore('SUCCESS', 1.0, 1000)
const failureScore = calculateFitnessScore('FAILED', 1.0, 1000)
const timeoutScore = calculateFitnessScore('TIMEOUT', 1.0, 1000)

console.log(`   Success score: ${successScore}`)
console.log(`   Failure score: ${failureScore}`)
console.log(`   Timeout score: ${timeoutScore}`)
console.log(`   ✓ Success > Failure: ${successScore > failureScore ? 'PASS' : 'FAIL'}`)
console.log(`   ✓ Success bonus: ${successScore - failureScore === 1000 ? 'PASS' : 'FAIL'}`)

// Test 3: Winner Selection
console.log('\n3. Testing winner selection...')
const mockResults: SandboxResult[] = [
  {
    sandboxId: 'sb1',
    strategyId: 'st1',
    status: 'SUCCESS',
    durationMs: 2000,
    costIncurred: 0.5,
    fitnessScore: calculateFitnessScore('SUCCESS', 0.5, 2000),
    completedAt: new Date().toISOString()
  },
  {
    sandboxId: 'sb2',
    strategyId: 'st2',
    status: 'FAILED',
    durationMs: 1000,
    costIncurred: 0.3,
    fitnessScore: calculateFitnessScore('FAILED', 0.3, 1000),
    completedAt: new Date().toISOString()
  },
  {
    sandboxId: 'sb3',
    strategyId: 'st3',
    status: 'SUCCESS',
    durationMs: 3000,
    costIncurred: 1.0,
    fitnessScore: calculateFitnessScore('SUCCESS', 1.0, 3000),
    completedAt: new Date().toISOString()
  }
]

const winner = selectWinningStrategy(mockResults)
console.log(`   Winner strategy: ${winner?.strategyId}`)
console.log(`   Winner fitness: ${winner?.fitnessScore}`)
console.log(`   ✓ Winner selected: ${winner?.strategyId === 'st1' ? 'PASS' : 'FAIL'}`)

// Test 4: Cost Estimation
console.log('\n4. Testing cost estimation...')
const gpt4Cost = estimateStepCost('gpt-4', 1000, 500, 30000)
const gpt35Cost = estimateStepCost('gpt-3.5-turbo', 1000, 500, 30000)
const claudeCost = estimateStepCost('claude-sonnet', 1000, 500, 30000)

console.log(`   GPT-4 cost: $${gpt4Cost.toFixed(4)}`)
console.log(`   GPT-3.5 cost: $${gpt35Cost.toFixed(4)}`)
console.log(`   Claude cost: $${claudeCost.toFixed(4)}`)
console.log(`   ✓ All positive: ${gpt4Cost > 0 && gpt35Cost > 0 && claudeCost > 0 ? 'PASS' : 'FAIL'}`)
console.log(`   ✓ GPT-4 > GPT-3.5: ${gpt4Cost > gpt35Cost ? 'PASS' : 'FAIL'}`)

// Test 5: Type Imports
console.log('\n5. Testing type imports...')
try {
  const { IncidentSchema, RepairStrategySchema, AntibodySchema } = await import('../types/index.js')
  console.log(`   ✓ Incident schema: ${IncidentSchema ? 'PASS' : 'FAIL'}`)
  console.log(`   ✓ Strategy schema: ${RepairStrategySchema ? 'PASS' : 'FAIL'}`)
  console.log(`   ✓ Antibody schema: ${AntibodySchema ? 'PASS' : 'FAIL'}`)
} catch (error) {
  console.log(`   ✗ Type import error: ${error}`)
}

console.log('\n🎉 Setup validation complete!')
console.log('\nNext steps:')
console.log('- All core types and utilities are ready')
console.log('- Fast-check is installed for property-based testing')
console.log('- Ready to implement Motia steps')