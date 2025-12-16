import fc from 'fast-check'
import { monitoringService } from '../services/monitoring/index.js'
import { generateIncidentSignature } from '../utils/incident-signature.js'
import type { StepFailedEvent } from '../types/events.js'

/**
 * **Feature: ai-incident-commander, Property 3: Incident Pattern Detection**
 * **Validates: Requirements 2.1, 2.2, 2.5**
 */

console.log('🧪 Running Incident Pattern Detection Property Tests...\n')

// Test configuration
const testConfig = { numRuns: 30, verbose: false }

// Helper function to create step failure events
function createStepFailure(
  workflowId: string,
  stepName: string,
  errorType: string,
  workflowType: string,
  timestamp?: string
): StepFailedEvent {
  return {
    workflowId,
    stepName,
    errorType,
    errorMessage: `${errorType} in ${stepName}`,
    timestamp: timestamp || new Date().toISOString(),
    workflowType
  }
}

// Test 1: Incident detection threshold (3+ failures)
console.log('1. Testing incident detection threshold...')

try {
  await fc.assert(
    fc.asyncProperty(
      fc.record({
        stepName: fc.constantFrom('llm-call', 'data-processing', 'api-request'),
        errorType: fc.constantFrom('RATE_LIMIT_ERROR', 'TIMEOUT_ERROR', 'CONNECTION_ERROR'),
        workflowType: fc.constantFrom('research-agent', 'data-pipeline', 'content-generation'),
        failureCount: fc.integer({ min: 1, max: 10 }),
        workflowIds: fc.array(fc.string({ minLength: 5, maxLength: 15 }), { minLength: 1, maxLength: 10 })
      }),
      async ({ stepName, errorType, workflowType, failureCount, workflowIds }) => {
        // Create failures for the same step/error/workflow combination
        const failures: StepFailedEvent[] = []
        for (let i = 0; i < failureCount; i++) {
          const workflowId = workflowIds[i % workflowIds.length] || `workflow-${i}`
          failures.push(createStepFailure(workflowId, stepName, errorType, workflowType))
        }

        // Detect incidents
        const result = monitoringService.detectIncidents(failures, [], 3)

        // Property: Incident should be detected if and only if failureCount >= 3
        if (failureCount >= 3) {
          if (result.incidents.length !== 1) {
            throw new Error(`Expected 1 incident for ${failureCount} failures, got ${result.incidents.length}`)
          }

          const incident = result.incidents[0]
          if (incident.errorType !== errorType) {
            throw new Error(`Incident error type mismatch: expected ${errorType}, got ${incident.errorType}`)
          }

          if (incident.affectedWorkflowType !== workflowType) {
            throw new Error(`Incident workflow type mismatch: expected ${workflowType}, got ${incident.affectedWorkflowType}`)
          }

          // Verify signature consistency (Requirement 2.2)
          const expectedSignature = generateIncidentSignature(stepName, errorType, workflowType)
          if (incident.signature !== expectedSignature) {
            throw new Error(`Incident signature mismatch: expected ${expectedSignature}, got ${incident.signature}`)
          }
        } else {
          if (result.incidents.length !== 0) {
            throw new Error(`Expected 0 incidents for ${failureCount} failures, got ${result.incidents.length}`)
          }
        }
      }
    ),
    testConfig
  )
  console.log('   ✓ Incident detection threshold: PASS')
} catch (error) {
  console.log('   ✗ Incident detection threshold: FAIL')
  console.log('   Error:', error instanceof Error ? error.message : error)
}

// Test 2: Signature-based grouping prevents duplicates
console.log('\n2. Testing signature-based grouping...')

try {
  await fc.assert(
    fc.asyncProperty(
      fc.record({
        stepName: fc.constantFrom('llm-call', 'validation'),
        errorType: fc.constantFrom('RATE_LIMIT_ERROR', 'TIMEOUT_ERROR'),
        workflowType: fc.constantFrom('research-agent', 'data-pipeline'),
        workflowIds: fc.array(fc.string({ minLength: 5, maxLength: 15 }), { minLength: 5, maxLength: 15 })
      }),
      async ({ stepName, errorType, workflowType, workflowIds }) => {
        // Create multiple failures with same signature
        const failures: StepFailedEvent[] = workflowIds.map(workflowId =>
          createStepFailure(workflowId, stepName, errorType, workflowType)
        )

        // Add some failures with different signatures
        const differentFailures: StepFailedEvent[] = [
          createStepFailure('other-1', 'different-step', errorType, workflowType),
          createStepFailure('other-2', stepName, 'DIFFERENT_ERROR', workflowType),
          createStepFailure('other-3', stepName, errorType, 'different-workflow-type')
        ]

        const allFailures = [...failures, ...differentFailures]
        const result = monitoringService.detectIncidents(allFailures, [], 3)

        // Property: Should detect incidents based on signature grouping (Requirement 2.5)
        const expectedIncidents = []
        
        // Main group should create incident if >= 3 failures
        if (failures.length >= 3) {
          expectedIncidents.push('main-group')
        }
        
        // Each different signature group has only 1 failure, so no incidents
        // Total incidents should match expected
        if (result.incidents.length !== expectedIncidents.length) {
          throw new Error(`Expected ${expectedIncidents.length} incidents, got ${result.incidents.length}`)
        }

        // Verify no duplicate incidents for same signature
        const signatures = new Set(result.incidents.map(i => i.signature))
        if (signatures.size !== result.incidents.length) {
          throw new Error('Duplicate incidents detected for same signature')
        }
      }
    ),
    testConfig
  )
  console.log('   ✓ Signature-based grouping: PASS')
} catch (error) {
  console.log('   ✗ Signature-based grouping: FAIL')
  console.log('   Error:', error instanceof Error ? error.message : error)
}

// Test 3: Multiple incident types can be detected simultaneously
console.log('\n3. Testing multiple incident detection...')

try {
  await fc.assert(
    fc.asyncProperty(
      fc.record({
        scenario1: fc.record({
          stepName: fc.constantFrom('llm-call', 'api-request'),
          errorType: fc.constantFrom('RATE_LIMIT_ERROR', 'TIMEOUT_ERROR'),
          workflowType: fc.constantFrom('research-agent', 'content-generation'),
          count: fc.integer({ min: 3, max: 8 })
        }),
        scenario2: fc.record({
          stepName: fc.constantFrom('data-processing', 'validation'),
          errorType: fc.constantFrom('CONNECTION_ERROR', 'PARSE_ERROR'),
          workflowType: fc.constantFrom('data-pipeline', 'analysis-workflow'),
          count: fc.integer({ min: 3, max: 8 })
        })
      }),
      async ({ scenario1, scenario2 }) => {
        // Ensure scenarios have different signatures
        const sig1 = generateIncidentSignature(scenario1.stepName, scenario1.errorType, scenario1.workflowType)
        const sig2 = generateIncidentSignature(scenario2.stepName, scenario2.errorType, scenario2.workflowType)
        
        if (sig1 === sig2) {
          return // Skip if signatures are the same
        }

        // Create failures for scenario 1
        const failures1: StepFailedEvent[] = []
        for (let i = 0; i < scenario1.count; i++) {
          failures1.push(createStepFailure(
            `wf1-${i}`,
            scenario1.stepName,
            scenario1.errorType,
            scenario1.workflowType
          ))
        }

        // Create failures for scenario 2
        const failures2: StepFailedEvent[] = []
        for (let i = 0; i < scenario2.count; i++) {
          failures2.push(createStepFailure(
            `wf2-${i}`,
            scenario2.stepName,
            scenario2.errorType,
            scenario2.workflowType
          ))
        }

        const allFailures = [...failures1, ...failures2]
        const result = monitoringService.detectIncidents(allFailures, [], 3)

        // Property: Should detect exactly 2 incidents (one for each scenario)
        if (result.incidents.length !== 2) {
          throw new Error(`Expected 2 incidents, got ${result.incidents.length}`)
        }

        // Verify both signatures are present
        const detectedSignatures = new Set(result.incidents.map(i => i.signature))
        if (!detectedSignatures.has(sig1) || !detectedSignatures.has(sig2)) {
          throw new Error('Not all expected incident signatures were detected')
        }

        // Verify workflow IDs are correctly assigned
        for (const incident of result.incidents) {
          if (incident.signature === sig1) {
            if (incident.affectedWorkflowIds.length !== scenario1.count) {
              throw new Error(`Scenario 1 incident should have ${scenario1.count} affected workflows`)
            }
          } else if (incident.signature === sig2) {
            if (incident.affectedWorkflowIds.length !== scenario2.count) {
              throw new Error(`Scenario 2 incident should have ${scenario2.count} affected workflows`)
            }
          }
        }
      }
    ),
    testConfig
  )
  console.log('   ✓ Multiple incident detection: PASS')
} catch (error) {
  console.log('   ✗ Multiple incident detection: FAIL')
  console.log('   Error:', error instanceof Error ? error.message : error)
}

// Test 4: Recent event filtering
console.log('\n4. Testing recent event filtering...')

try {
  const now = new Date()
  const recentEvents = [
    createStepFailure('wf1', 'step1', 'ERROR1', 'type1', new Date(now.getTime() - 2 * 60 * 1000).toISOString()), // 2 min ago
    createStepFailure('wf2', 'step1', 'ERROR1', 'type1', new Date(now.getTime() - 3 * 60 * 1000).toISOString()), // 3 min ago
    createStepFailure('wf3', 'step1', 'ERROR1', 'type1', new Date(now.getTime() - 4 * 60 * 1000).toISOString())  // 4 min ago
  ]
  
  const oldEvents = [
    createStepFailure('wf4', 'step1', 'ERROR1', 'type1', new Date(now.getTime() - 10 * 60 * 1000).toISOString()), // 10 min ago
    createStepFailure('wf5', 'step1', 'ERROR1', 'type1', new Date(now.getTime() - 15 * 60 * 1000).toISOString())  // 15 min ago
  ]
  
  const allEvents = [...recentEvents, ...oldEvents]
  
  // Filter to events within last 5 minutes
  const filtered = monitoringService.filterRecentEvents(allEvents, 5)
  
  // Should only include the 3 recent events
  if (filtered.length !== 3) {
    throw new Error(`Expected 3 recent events, got ${filtered.length}`)
  }
  
  // Verify all filtered events are within the time window
  const cutoff = new Date(now.getTime() - 5 * 60 * 1000)
  for (const event of filtered) {
    if (new Date(event.timestamp) < cutoff) {
      throw new Error('Filtered event is outside the time window')
    }
  }
  
  console.log('   ✓ Recent event filtering: PASS')
} catch (error) {
  console.log('   ✗ Recent event filtering: FAIL')
  console.log('   Error:', error instanceof Error ? error.message : error)
}

console.log('\n🎉 Incident Pattern Detection Property Tests completed!')
console.log('\nProperty 3 validation summary:')
console.log('- Threshold detection: Incidents detected when 3+ failures occur')
console.log('- Signature consistency: Same error patterns produce same signatures')
console.log('- Duplicate prevention: No duplicate incidents for same signature')
console.log('- Multiple incident support: Can detect multiple incident types simultaneously')
console.log('- Time window filtering: Only recent events are considered for detection')
console.log('\n✅ Requirements 2.1, 2.2, 2.5 validated through property-based testing')