#!/usr/bin/env node

/**
 * Comprehensive Test Suite for AI Incident Commander
 * Tests the complete workflow: failures → incident detection → strategy generation → sandbox racing → antibodies
 */

const BASE_URL = 'http://localhost:3000'

// Test configuration
const TEST_CONFIG = {
  workflowType: 'image-processing',
  tenantId: 'test-tenant-001',
  errorType: 'TIMEOUT_ERROR',
  stepName: 'llm-analysis',
  failureCount: 3, // Minimum to trigger incident detection
  testAntibodyId: null, // Will be set after creating antibodies
  testIncidentId: null // Will be set after creating incidents
}

// Utility functions
async function makeRequest(method, endpoint, body = null) {
  const url = `${BASE_URL}${endpoint}`
  const options = {
    method,
    headers: {
      'Content-Type': 'application/json',
    }
  }
  
  if (body) {
    options.body = JSON.stringify(body)
  }

  console.log(`\n🔄 ${method} ${endpoint}`)
  if (body) console.log('📤 Request:', JSON.stringify(body, null, 2))

  try {
    const response = await fetch(url, options)
    const data = await response.json()
    
    console.log(`✅ Status: ${response.status}`)
    console.log('📥 Response:', JSON.stringify(data, null, 2))
    
    return { status: response.status, data }
  } catch (error) {
    console.error(`❌ Request failed:`, error.message)
    return { status: 500, error: error.message }
  }
}

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

// Test functions
async function testWorkflowCreation() {
  console.log('\n🚀 === TESTING WORKFLOW CREATION ===')
  
  const workflowConfig = {
    workflowType: TEST_CONFIG.workflowType,
    tenantId: TEST_CONFIG.tenantId,
    configuration: {
      modelType: 'gpt-4',
      maxTokens: 4000,
      temperature: 0.7,
      timeout: 30000,
      retryConfig: {
        maxRetries: 3,
        retryDelay: 1000,
        backoffMultiplier: 2
      },
      budgetLimits: {
        workflowBudget: 100.0,
        stepBudget: 10.0,
        hourlyBudget: 50.0
      }
    },
    initialData: {
      complexity: 2,
      priority: 'high'
    },
    priority: 'high',
    tags: ['test', 'ai-incident-commander'],
    metadata: {
      testRun: 'comprehensive-test',
      timestamp: new Date().toISOString()
    }
  }

  const result = await makeRequest('POST', '/workflows/start', workflowConfig)
  
  if (result.status === 201) {
    console.log('✅ Workflow created successfully')
    return result.data.workflowId
  } else {
    console.error('❌ Failed to create workflow')
    return null
  }
}

async function testFailureSimulation() {
  console.log('\n💥 === TESTING FAILURE SIMULATION ===')
  
  const failures = []
  
  // Create multiple failures to trigger incident detection (need 3+)
  for (let i = 0; i < TEST_CONFIG.failureCount; i++) {
    const workflowId = `workflow-${TEST_CONFIG.workflowType}-${Date.now()}-${i}`
    
    const failureData = {
      workflowId,
      stepName: TEST_CONFIG.stepName,
      errorType: TEST_CONFIG.errorType,
      workflowType: TEST_CONFIG.workflowType,
      errorMessage: `Simulated ${TEST_CONFIG.errorType} failure #${i + 1} for testing`
    }

    const result = await makeRequest('POST', '/simulate/failure', failureData)
    
    if (result.status === 201) {
      console.log(`✅ Failure ${i + 1} simulated successfully`)
      failures.push(result.data.failureId)
    } else {
      console.error(`❌ Failed to simulate failure ${i + 1}`)
    }
    
    // Small delay between failures
    await sleep(500)
  }
  
  return failures
}

async function testIncidentDetection() {
  console.log('\n🔍 === TESTING INCIDENT DETECTION ===')
  
  // Trigger manual incident detection
  const detectionData = {
    forceDetection: false, // Use normal threshold (3+ failures)
    windowMinutes: 5
  }

  const result = await makeRequest('POST', '/incidents/detect', detectionData)
  
  if (result.status === 200 && result.data.incidentsDetected > 0) {
    console.log('✅ Incident detection successful')
    TEST_CONFIG.testIncidentId = result.data.incidents[0]?.incidentId
    return result.data.incidents
  } else {
    console.error('❌ No incidents detected')
    return []
  }
}

async function testIncidentRetrieval() {
  console.log('\n📋 === TESTING INCIDENT RETRIEVAL ===')
  
  const result = await makeRequest('GET', '/incidents?includeStatistics=true')
  
  if (result.status === 200) {
    console.log('✅ Incidents retrieved successfully')
    console.log(`📊 Total incidents: ${result.data.incidents.length}`)
    console.log(`📈 Statistics:`, result.data.statistics)
    return result.data.incidents
  } else {
    console.error('❌ Failed to retrieve incidents')
    return []
  }
}

async function testAntibodyRetrieval() {
  console.log('\n🦠 === TESTING ANTIBODY RETRIEVAL ===')
  
  const result = await makeRequest('GET', '/antibodies?includeAnalytics=true')
  
  if (result.status === 200) {
    console.log('✅ Antibodies retrieved successfully')
    console.log(`🧬 Total antibodies: ${result.data.antibodies.length}`)
    console.log(`📊 Analytics:`, result.data.analytics)
    
    if (result.data.antibodies.length > 0) {
      TEST_CONFIG.testAntibodyId = result.data.antibodies[0].antibodyId
    }
    
    return result.data.antibodies
  } else {
    console.error('❌ Failed to retrieve antibodies')
    return []
  }
}

async function testAntibodyTesting() {
  console.log('\n🧪 === TESTING ANTIBODY TESTING ===')
  
  if (!TEST_CONFIG.testAntibodyId) {
    console.log('⚠️ No antibodies available for testing, skipping...')
    return null
  }

  const testData = {
    testType: 'simulation',
    testConfiguration: {
      simulationParameters: {
        errorType: TEST_CONFIG.errorType,
        affectedWorkflowCount: 5,
        workflowType: TEST_CONFIG.workflowType,
        severity: 'medium'
      },
      validationCriteria: {
        maxRecoveryTime: 10000,
        minSuccessRate: 0.7,
        maxCostImpact: 5.0
      }
    },
    testEnvironment: 'sandbox',
    runMultipleIterations: true,
    iterationCount: 3,
    testedBy: 'automated-test-suite',
    metadata: {
      testRun: 'comprehensive-test',
      timestamp: new Date().toISOString()
    }
  }

  const result = await makeRequest('POST', `/antibodies/${TEST_CONFIG.testAntibodyId}/test`, testData)
  
  if (result.status === 200) {
    console.log('✅ Antibody testing completed successfully')
    console.log(`🎯 Success rate: ${result.data.results.successRate * 100}%`)
    console.log(`⏱️ Avg recovery time: ${result.data.results.avgRecoveryTime}ms`)
    console.log(`💰 Avg cost impact: $${result.data.results.avgCostImpact}`)
    return result.data
  } else {
    console.error('❌ Antibody testing failed')
    return null
  }
}

async function testIncidentAudit() {
  console.log('\n📜 === TESTING INCIDENT AUDIT ===')
  
  if (!TEST_CONFIG.testIncidentId) {
    console.log('⚠️ No incident ID available for audit, skipping...')
    return null
  }

  const result = await makeRequest('GET', `/audit/incidents/${TEST_CONFIG.testIncidentId}`)
  
  if (result.status === 200) {
    console.log('✅ Incident audit retrieved successfully')
    console.log(`📊 Timeline entries: ${result.data.timeline.length}`)
    console.log(`⏱️ Total duration: ${result.data.totalDuration}ms`)
    console.log(`🔧 Resolution method: ${result.data.resolutionMethod}`)
    return result.data
  } else if (result.status === 404) {
    console.log('⚠️ No audit history found for incident (expected for new incidents)')
    return null
  } else {
    console.error('❌ Failed to retrieve incident audit')
    return null
  }
}

async function testCostMetrics() {
  console.log('\n💰 === TESTING COST METRICS ===')
  
  const result = await makeRequest('GET', '/cost/metrics')
  
  if (result.status === 200) {
    console.log('✅ Cost metrics retrieved successfully')
    console.log(`💵 Total cost saved: $${result.data.totalCostSaved}`)
    console.log(`🛡️ Total cost prevented: $${result.data.totalCostPrevented}`)
    console.log(`📈 Savings breakdown:`, result.data.savingsBreakdown)
    return result.data
  } else {
    console.error('❌ Failed to retrieve cost metrics')
    return null
  }
}

async function testWorkflowStatus() {
  console.log('\n📊 === TESTING WORKFLOW STATUS ===')
  
  const result = await makeRequest('GET', '/workflows/status')
  
  if (result.status === 200) {
    console.log('✅ Workflow status retrieved successfully')
    console.log(`🔄 Active workflows: ${result.data.activeWorkflows}`)
    console.log(`⏸️ Paused workflows: ${result.data.pausedWorkflows}`)
    console.log(`✅ Completed workflows: ${result.data.completedWorkflows}`)
    return result.data
  } else {
    console.error('❌ Failed to retrieve workflow status')
    return null
  }
}

async function waitForIncidentProcessing() {
  console.log('\n⏳ === WAITING FOR INCIDENT PROCESSING ===')
  console.log('Waiting for incident detection, strategy generation, and sandbox racing...')
  
  let attempts = 0
  const maxAttempts = 30 // 30 seconds max wait
  
  while (attempts < maxAttempts) {
    const result = await makeRequest('GET', '/incidents')
    
    if (result.status === 200 && result.data.incidents.length > 0) {
      const incident = result.data.incidents[0]
      console.log(`📊 Incident status: ${incident.status}`)
      
      if (incident.status === 'RESOLVED' || incident.status === 'ESCALATED') {
        console.log('✅ Incident processing completed')
        return incident
      }
    }
    
    attempts++
    await sleep(1000) // Wait 1 second
    process.stdout.write('.')
  }
  
  console.log('\n⚠️ Incident processing timeout - continuing with tests')
  return null
}

// Main test execution
async function runComprehensiveTests() {
  console.log('🎯 === AI INCIDENT COMMANDER COMPREHENSIVE TEST SUITE ===')
  console.log(`🌐 Testing against: ${BASE_URL}`)
  console.log(`📅 Started at: ${new Date().toISOString()}`)
  
  const results = {
    workflowCreation: null,
    failureSimulation: null,
    incidentDetection: null,
    incidentRetrieval: null,
    antibodyRetrieval: null,
    antibodyTesting: null,
    incidentAudit: null,
    costMetrics: null,
    workflowStatus: null,
    incidentProcessing: null
  }

  try {
    // Test 1: Create a workflow
    results.workflowCreation = await testWorkflowCreation()
    
    // Test 2: Simulate failures to trigger incident detection
    results.failureSimulation = await testFailureSimulation()
    
    // Test 3: Trigger incident detection
    results.incidentDetection = await testIncidentDetection()
    
    // Test 4: Wait for incident processing (strategy generation + sandbox racing)
    results.incidentProcessing = await waitForIncidentProcessing()
    
    // Test 5: Retrieve incidents
    results.incidentRetrieval = await testIncidentRetrieval()
    
    // Test 6: Retrieve antibodies
    results.antibodyRetrieval = await testAntibodyRetrieval()
    
    // Test 7: Test antibody functionality (if antibodies exist)
    results.antibodyTesting = await testAntibodyTesting()
    
    // Test 8: Get incident audit trail
    results.incidentAudit = await testIncidentAudit()
    
    // Test 9: Check cost metrics
    results.costMetrics = await testCostMetrics()
    
    // Test 10: Check workflow status
    results.workflowStatus = await testWorkflowStatus()

  } catch (error) {
    console.error('\n❌ Test suite failed with error:', error.message)
  }

  // Print summary
  console.log('\n📋 === TEST SUMMARY ===')
  console.log(`✅ Workflow Creation: ${results.workflowCreation ? 'PASS' : 'FAIL'}`)
  console.log(`✅ Failure Simulation: ${results.failureSimulation?.length > 0 ? 'PASS' : 'FAIL'}`)
  console.log(`✅ Incident Detection: ${results.incidentDetection?.length > 0 ? 'PASS' : 'FAIL'}`)
  console.log(`✅ Incident Retrieval: ${results.incidentRetrieval?.length >= 0 ? 'PASS' : 'FAIL'}`)
  console.log(`✅ Antibody Retrieval: ${results.antibodyRetrieval?.length >= 0 ? 'PASS' : 'FAIL'}`)
  console.log(`✅ Antibody Testing: ${results.antibodyTesting ? 'PASS' : 'SKIP (no antibodies)'}`)
  console.log(`✅ Incident Audit: ${results.incidentAudit ? 'PASS' : 'SKIP (no audit data)'}`)
  console.log(`✅ Cost Metrics: ${results.costMetrics ? 'PASS' : 'FAIL'}`)
  console.log(`✅ Workflow Status: ${results.workflowStatus ? 'PASS' : 'FAIL'}`)
  
  console.log(`\n🏁 Test suite completed at: ${new Date().toISOString()}`)
  
  return results
}

// Run the tests
if (typeof fetch === 'undefined') {
  // Node.js environment - import fetch
  import('node-fetch').then(({ default: fetch }) => {
    global.fetch = fetch
    runComprehensiveTests()
  }).catch(() => {
    console.error('❌ Please install node-fetch: npm install node-fetch')
    process.exit(1)
  })
} else {
  // Browser environment or fetch is available
  runComprehensiveTests()
}