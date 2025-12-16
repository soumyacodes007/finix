import { monitoringService } from '../services/monitoring/index.js'
import { generateIncidentSignature } from '../utils/incident-signature.js'
import type { StepFailedEvent } from '../types/events.js'

console.log('🧪 Validating Detection Layer Integration...\n')

// Test the complete detection flow
async function testDetectionFlow() {
  console.log('1. Testing incident detection flow...')

  // Create test failures that should trigger an incident
  const failures: StepFailedEvent[] = [
    {
      workflowId: 'wf-001',
      stepName: 'llm-call',
      errorType: 'RATE_LIMIT_ERROR',
      errorMessage: 'OpenAI rate limit exceeded',
      timestamp: new Date().toISOString(),
      workflowType: 'research-agent'
    },
    {
      workflowId: 'wf-002',
      stepName: 'llm-call',
      errorType: 'RATE_LIMIT_ERROR',
      errorMessage: 'OpenAI rate limit exceeded',
      timestamp: new Date().toISOString(),
      workflowType: 'research-agent'
    },
    {
      workflowId: 'wf-003',
      stepName: 'llm-call',
      errorType: 'RATE_LIMIT_ERROR',
      errorMessage: 'OpenAI rate limit exceeded',
      timestamp: new Date().toISOString(),
      workflowType: 'research-agent'
    }
  ]

  // Test incident detection
  const result = monitoringService.detectIncidents(failures, [], 3)

  console.log(`   Failures processed: ${failures.length}`)
  console.log(`   Incidents detected: ${result.incidents.length}`)
  console.log(`   Groups analyzed: ${result.groupsAnalyzed}`)

  if (result.incidents.length !== 1) {
    throw new Error(`Expected 1 incident, got ${result.incidents.length}`)
  }

  const incident = result.incidents[0]
  console.log(`   Incident ID: ${incident.incidentId}`)
  console.log(`   Signature: ${incident.signature.substring(0, 16)}...`)
  console.log(`   Error Type: ${incident.errorType}`)
  console.log(`   Affected Workflows: ${incident.affectedWorkflowIds.length}`)

  // Verify incident properties
  if (incident.errorType !== 'RATE_LIMIT_ERROR') {
    throw new Error(`Expected RATE_LIMIT_ERROR, got ${incident.errorType}`)
  }

  if (incident.affectedWorkflowIds.length !== 3) {
    throw new Error(`Expected 3 affected workflows, got ${incident.affectedWorkflowIds.length}`)
  }

  if (incident.status !== 'DETECTED') {
    throw new Error(`Expected DETECTED status, got ${incident.status}`)
  }

  console.log('   ✓ Incident detection flow: PASS')
}

// Test signature consistency
async function testSignatureConsistency() {
  console.log('\n2. Testing signature consistency...')

  const signature1 = generateIncidentSignature('llm-call', 'RATE_LIMIT_ERROR', 'research-agent')
  const signature2 = generateIncidentSignature('llm-call', 'RATE_LIMIT_ERROR', 'research-agent')
  const signature3 = generateIncidentSignature('api-call', 'RATE_LIMIT_ERROR', 'research-agent')

  console.log(`   Signature 1: ${signature1.substring(0, 16)}...`)
  console.log(`   Signature 2: ${signature2.substring(0, 16)}...`)
  console.log(`   Signature 3: ${signature3.substring(0, 16)}...`)

  if (signature1 !== signature2) {
    throw new Error('Same inputs should produce same signature')
  }

  if (signature1 === signature3) {
    throw new Error('Different inputs should produce different signatures')
  }

  console.log('   ✓ Signature consistency: PASS')
}

// Test event filtering
async function testEventFiltering() {
  console.log('\n3. Testing event filtering...')

  const now = new Date()
  const events = [
    {
      workflowId: 'wf1',
      stepName: 'test',
      errorType: 'ERROR',
      errorMessage: 'test',
      workflowType: 'test',
      timestamp: new Date(now.getTime() - 2 * 60 * 1000).toISOString() // 2 min ago
    },
    {
      workflowId: 'wf2',
      stepName: 'test',
      errorType: 'ERROR',
      errorMessage: 'test',
      workflowType: 'test',
      timestamp: new Date(now.getTime() - 10 * 60 * 1000).toISOString() // 10 min ago
    }
  ]

  const filtered = monitoringService.filterRecentEvents(events, 5)

  console.log(`   Total events: ${events.length}`)
  console.log(`   Filtered events (5 min window): ${filtered.length}`)

  if (filtered.length !== 1) {
    throw new Error(`Expected 1 recent event, got ${filtered.length}`)
  }

  console.log('   ✓ Event filtering: PASS')
}

// Test grouping logic
async function testFailureGrouping() {
  console.log('\n4. Testing failure grouping...')

  const failures: StepFailedEvent[] = [
    // Group 1: llm-call + RATE_LIMIT_ERROR + research-agent (3 failures)
    { workflowId: 'wf1', stepName: 'llm-call', errorType: 'RATE_LIMIT_ERROR', errorMessage: 'test', timestamp: new Date().toISOString(), workflowType: 'research-agent' },
    { workflowId: 'wf2', stepName: 'llm-call', errorType: 'RATE_LIMIT_ERROR', errorMessage: 'test', timestamp: new Date().toISOString(), workflowType: 'research-agent' },
    { workflowId: 'wf3', stepName: 'llm-call', errorType: 'RATE_LIMIT_ERROR', errorMessage: 'test', timestamp: new Date().toISOString(), workflowType: 'research-agent' },
    
    // Group 2: api-call + TIMEOUT_ERROR + data-pipeline (2 failures - should not trigger incident)
    { workflowId: 'wf4', stepName: 'api-call', errorType: 'TIMEOUT_ERROR', errorMessage: 'test', timestamp: new Date().toISOString(), workflowType: 'data-pipeline' },
    { workflowId: 'wf5', stepName: 'api-call', errorType: 'TIMEOUT_ERROR', errorMessage: 'test', timestamp: new Date().toISOString(), workflowType: 'data-pipeline' }
  ]

  const groups = monitoringService.groupFailuresBySignature(failures)
  const incidents = monitoringService.detectIncidentsFromGroups(groups, 3)

  console.log(`   Total failures: ${failures.length}`)
  console.log(`   Groups created: ${groups.size}`)
  console.log(`   Incidents detected: ${incidents.length}`)

  if (groups.size !== 2) {
    throw new Error(`Expected 2 groups, got ${groups.size}`)
  }

  if (incidents.length !== 1) {
    throw new Error(`Expected 1 incident (only group 1 meets threshold), got ${incidents.length}`)
  }

  console.log('   ✓ Failure grouping: PASS')
}

// Run all tests
async function runAllTests() {
  try {
    await testDetectionFlow()
    await testSignatureConsistency()
    await testEventFiltering()
    await testFailureGrouping()

    console.log('\n🎉 Detection Layer Validation Complete!')
    console.log('\nValidation Summary:')
    console.log('✅ Incident detection flow working correctly')
    console.log('✅ Signature generation is consistent and unique')
    console.log('✅ Event filtering respects time windows')
    console.log('✅ Failure grouping prevents duplicate incidents')
    console.log('✅ Threshold-based incident detection (3+ failures)')
    console.log('\n🔧 Detection Layer is ready for integration!')

  } catch (error) {
    console.error('\n❌ Detection Layer Validation Failed!')
    console.error('Error:', error instanceof Error ? error.message : error)
    process.exit(1)
  }
}

// Run validation
runAllTests()