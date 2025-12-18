#!/usr/bin/env node

/**
 * Focused test for antibodies and sandbox functionality
 * Tests the specific issues identified in the context transfer
 */

const BASE_URL = 'http://localhost:3000'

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

async function testAntibodyRetrieval() {
  console.log('\n🧬 === TESTING ANTIBODY RETRIEVAL ===')
  
  // Test the working test endpoint first
  console.log('\n1. Testing working test endpoint:')
  const testResult = await makeRequest('GET', '/test/antibodies')
  
  if (testResult.status === 200) {
    console.log(`✅ Test endpoint works: ${testResult.data.count} antibodies found`)
    console.log(`   Antibody IDs: ${testResult.data.antibodies.map(a => a.antibodyId).join(', ')}`)
  } else {
    console.log('❌ Test endpoint failed')
    return { success: false, reason: 'Test endpoint failed' }
  }
  
  // Test the main endpoint
  console.log('\n2. Testing main antibodies endpoint:')
  const mainResult = await makeRequest('GET', '/antibodies')
  
  if (mainResult.status === 200) {
    console.log(`📊 Main endpoint result: ${mainResult.data.antibodies.length} antibodies`)
    if (mainResult.data.antibodies.length === 0) {
      console.log('⚠️ Main endpoint returns empty but test endpoint has data - server restart needed')
      return { 
        success: false, 
        reason: 'Main endpoint not returning antibodies after fix',
        testEndpointCount: testResult.data.count,
        mainEndpointCount: 0
      }
    } else {
      console.log('✅ Main endpoint working correctly')
      return { 
        success: true, 
        antibodyCount: mainResult.data.antibodies.length,
        analytics: mainResult.data.analytics
      }
    }
  } else {
    console.log('❌ Main endpoint failed')
    return { success: false, reason: 'Main endpoint failed' }
  }
}

async function testEventSystemTriggers() {
  console.log('\n⚡ === TESTING EVENT SYSTEM TRIGGERS ===')
  
  // Create failures to trigger incident detection
  console.log('\n1. Creating test failures:')
  const failures = []
  for (let i = 0; i < 3; i++) {
    const failureData = {
      workflowId: `event-test-workflow-${Date.now()}-${i}`,
      stepName: 'ai-processing',
      errorType: 'TIMEOUT_ERROR',
      workflowType: 'event-test',
      errorMessage: `Event system test ${i + 1}`
    }

    const result = await makeRequest('POST', '/simulate/failure', failureData)
    if (result.status === 201) {
      failures.push(result.data.failureId)
      console.log(`  ✅ Failure ${i + 1} created`)
    }
  }
  
  // Trigger incident detection
  console.log('\n2. Triggering incident detection:')
  const detectionResult = await makeRequest('POST', '/incidents/detect', {
    forceDetection: false,
    windowMinutes: 5
  })
  
  if (detectionResult.status === 200) {
    console.log(`✅ Detection completed: ${detectionResult.data.incidentsDetected} incidents`)
    
    // Wait a moment for events to propagate
    console.log('\n3. Waiting for event propagation...')
    await new Promise(resolve => setTimeout(resolve, 5000))
    
    // Check if incident status changed from DETECTED to RACING
    console.log('\n4. Checking incident status progression:')
    const incidentsResult = await makeRequest('GET', '/incidents')
    
    if (incidentsResult.status === 200) {
      const recentIncidents = incidentsResult.data.incidents.filter(i => 
        i.affectedWorkflowType === 'event-test'
      )
      
      console.log(`📊 Found ${recentIncidents.length} event-test incidents`)
      
      for (const incident of recentIncidents) {
        console.log(`  Incident ${incident.incidentId}: ${incident.status}`)
        
        if (incident.status === 'RACING') {
          console.log('  ✅ Event system working - incident progressed to RACING')
          return { success: true, eventSystemWorking: true }
        } else if (incident.status === 'DETECTED') {
          console.log('  ⚠️ Incident stuck in DETECTED - event handlers not triggering')
        }
      }
      
      return { 
        success: false, 
        reason: 'Incidents not progressing automatically',
        incidentsFound: recentIncidents.length,
        statuses: recentIncidents.map(i => i.status)
      }
    }
  }
  
  return { success: false, reason: 'Detection failed' }
}

async function testSandboxFunctionality() {
  console.log('\n🏁 === TESTING SANDBOX FUNCTIONALITY ===')
  
  // Get an existing antibody to test
  const antibodiesResult = await makeRequest('GET', '/test/antibodies')
  
  if (antibodiesResult.status === 200 && antibodiesResult.data.count > 0) {
    const antibody = antibodiesResult.data.antibodies[0]
    console.log(`🧬 Testing antibody: ${antibody.antibodyId}`)
    
    // Test antibody in sandbox
    const testScenario = {
      name: 'Sandbox Test',
      testType: 'simulation',
      testConfiguration: {
        simulationParameters: {
          errorType: 'TIMEOUT_ERROR',
          affectedWorkflowCount: 3,
          workflowType: 'test-processing',
          severity: 'medium'
        },
        validationCriteria: {
          maxRecoveryTime: 5000,
          minSuccessRate: 0.7,
          maxCostImpact: 3.0
        }
      },
      testEnvironment: 'sandbox',
      runMultipleIterations: true,
      iterationCount: 3,
      testedBy: 'focused-test-suite'
    }

    const testResult = await makeRequest('POST', `/antibodies/${antibody.antibodyId}/test`, testScenario)
    
    if (testResult.status === 200) {
      console.log('✅ Sandbox testing successful')
      console.log(`  🎯 Success rate: ${(testResult.data.results.successRate * 100).toFixed(1)}%`)
      console.log(`  ⏱️ Avg recovery: ${testResult.data.results.avgRecoveryTime}ms`)
      console.log(`  🏆 Validation: ${testResult.data.validation.overallValidation ? 'PASS' : 'FAIL'}`)
      
      return { 
        success: true, 
        antibodyId: antibody.antibodyId,
        results: testResult.data.results,
        validation: testResult.data.validation
      }
    } else {
      console.log('❌ Sandbox testing failed')
      return { success: false, reason: 'Sandbox test failed', error: testResult.data?.error }
    }
  } else {
    console.log('⚠️ No antibodies available for sandbox testing')
    return { success: false, reason: 'No antibodies available' }
  }
}

async function testManualIncidentResolution() {
  console.log('\n🔧 === TESTING MANUAL INCIDENT RESOLUTION ===')
  
  // Get an active incident
  const incidentsResult = await makeRequest('GET', '/incidents')
  
  if (incidentsResult.status === 200) {
    const activeIncident = incidentsResult.data.incidents.find(i => i.status === 'DETECTED')
    
    if (activeIncident) {
      console.log(`📋 Resolving incident: ${activeIncident.incidentId}`)
      
      const resolutionData = {
        resolutionMethod: 'manual_fix',
        resolution: {
          description: 'Focused test resolution - timeout adjustment and retry logic',
          configurationChanges: {
            timeout: 40000,
            model: 'gpt-4',
            retryLogic: {
              maxRetries: 2,
              backoffMultiplier: 1.5
            }
          },
          preventionMeasures: 'Added timeout monitoring and retry strategy'
        },
        createAntibody: true,
        antibodyDetails: {
          strategyCode: JSON.stringify({
            model: 'gpt-4',
            provider: 'openai',
            timeout: 40000,
            maxRetries: 2,
            fallbackModel: 'gpt-3.5-turbo'
          }),
          confidence: 0.80,
          description: 'Focused test antibody with timeout and retry strategy'
        },
        resolvedBy: 'focused-test-suite',
        metadata: {
          testRun: 'focused-antibody-test',
          timestamp: new Date().toISOString()
        }
      }

      const resolveResult = await makeRequest('POST', `/incidents/${activeIncident.incidentId}/resolve`, resolutionData)
      
      if (resolveResult.status === 200) {
        console.log('✅ Incident resolved successfully')
        console.log(`  🧬 Antibody created: ${resolveResult.data.antibodyCreated}`)
        console.log(`  🆔 Antibody ID: ${resolveResult.data.antibodyId}`)
        
        return {
          success: true,
          incidentId: activeIncident.incidentId,
          antibodyCreated: resolveResult.data.antibodyCreated,
          antibodyId: resolveResult.data.antibodyId
        }
      } else {
        console.log('❌ Failed to resolve incident')
        console.log(`  Error: ${resolveResult.data?.error || 'Unknown error'}`)
        return { success: false, error: resolveResult.data?.error }
      }
    } else {
      console.log('⚠️ No active incidents found to resolve')
      return { success: false, reason: 'No active incidents' }
    }
  } else {
    console.log('❌ Failed to retrieve incidents')
    return { success: false, error: 'Failed to retrieve incidents' }
  }
}

// Main test execution
async function runFocusedTest() {
  console.log('🎯 === FOCUSED ANTIBODY & SANDBOX TEST ===')
  console.log(`🌐 Testing against: ${BASE_URL}`)
  console.log(`📅 Started at: ${new Date().toISOString()}`)
  
  const results = {
    antibodyRetrieval: null,
    eventSystem: null,
    sandboxTesting: null,
    manualResolution: null
  }

  try {
    // Test 1: Antibody Retrieval
    results.antibodyRetrieval = await testAntibodyRetrieval()
    
    // Test 2: Event System Triggers
    results.eventSystem = await testEventSystemTriggers()
    
    // Test 3: Sandbox Functionality
    results.sandboxTesting = await testSandboxFunctionality()
    
    // Test 4: Manual Resolution (creates new antibody)
    results.manualResolution = await testManualIncidentResolution()

  } catch (error) {
    console.error('\n❌ Test suite failed with error:', error.message)
  }

  // Print focused summary
  console.log('\n📋 === FOCUSED TEST SUMMARY ===')
  console.log(`🧬 Antibody Retrieval: ${results.antibodyRetrieval?.success ? 'PASS' : 'FAIL'}`)
  console.log(`⚡ Event System: ${results.eventSystem?.success ? 'PASS' : 'FAIL'}`)
  console.log(`🏁 Sandbox Testing: ${results.sandboxTesting?.success ? 'PASS' : 'FAIL'}`)
  console.log(`🔧 Manual Resolution: ${results.manualResolution?.success ? 'PASS' : 'FAIL'}`)
  
  // Detailed analysis
  if (!results.antibodyRetrieval?.success) {
    console.log(`\n🔍 ANTIBODY ISSUE: ${results.antibodyRetrieval?.reason}`)
    if (results.antibodyRetrieval?.testEndpointCount > 0) {
      console.log(`   📊 Test endpoint has ${results.antibodyRetrieval.testEndpointCount} antibodies`)
      console.log(`   🔄 Main endpoint needs server restart to pick up fix`)
    }
  }
  
  if (!results.eventSystem?.success) {
    console.log(`\n⚡ EVENT SYSTEM ISSUE: ${results.eventSystem?.reason}`)
    console.log(`   🔧 Event handlers (pause-orchestrator, strategy-generator) not triggering`)
    console.log(`   📊 Incidents stuck in DETECTED status instead of progressing to RACING`)
  }
  
  if (results.sandboxTesting?.success) {
    console.log(`\n🏁 SANDBOX SUCCESS:`)
    console.log(`   🧬 Tested antibody: ${results.sandboxTesting.antibodyId}`)
    console.log(`   🎯 Success rate: ${(results.sandboxTesting.results.successRate * 100).toFixed(1)}%`)
  }
  
  if (results.manualResolution?.success) {
    console.log(`\n🔧 MANUAL RESOLUTION SUCCESS:`)
    console.log(`   🧬 New antibody created: ${results.manualResolution.antibodyId}`)
  }
  
  console.log(`\n🏁 Focused test completed at: ${new Date().toISOString()}`)
  
  // Overall assessment
  const passedTests = Object.values(results).filter(r => r?.success).length
  console.log(`\n🎯 FOCUSED ASSESSMENT: ${passedTests}/4 tests passed`)
  
  if (passedTests >= 3) {
    console.log('🟢 CORE FUNCTIONALITY: WORKING')
    console.log('   ✅ Most components operational')
  } else if (passedTests >= 2) {
    console.log('🟡 CORE FUNCTIONALITY: PARTIALLY WORKING')
    console.log('   ⚠️ Some key issues need attention')
  } else {
    console.log('🔴 CORE FUNCTIONALITY: NEEDS DEBUGGING')
    console.log('   ❌ Multiple critical issues')
  }
  
  return results
}

// Run the focused test
if (typeof fetch === 'undefined') {
  import('node-fetch').then(({ default: fetch }) => {
    global.fetch = fetch
    runFocusedTest()
  }).catch(() => {
    console.error('❌ Please install node-fetch: npm install node-fetch')
    process.exit(1)
  })
} else {
  runFocusedTest()
}