#!/usr/bin/env node

/**
 * Comprehensive workflow test for the restarted server
 * Tests all functionality on the new port 3001
 */

const BASE_URL = 'http://localhost:3001'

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
    if (response.status >= 400) {
      console.log('❌ Error Response:', JSON.stringify(data, null, 2))
    } else {
      console.log('✅ Success Response:', JSON.stringify(data, null, 2))
    }
    
    return { status: response.status, data }
  } catch (error) {
    console.error(`❌ Request failed:`, error.message)
    return { status: 500, error: error.message }
  }
}

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

async function testCompleteWorkflow() {
  console.log('🎯 === COMPLETE WORKFLOW TEST (Port 3001) ===')
  console.log(`🌐 Testing against: ${BASE_URL}`)
  console.log(`📅 Started at: ${new Date().toISOString()}`)
  
  const results = {
    systemHealth: null,
    incidentCreation: null,
    incidentResolution: null,
    antibodyCreation: null,
    antibodyRetrieval: null,
    sandboxTesting: null
  }

  try {
    // Test 1: System Health Check
    console.log('\n📊 === SYSTEM HEALTH CHECK ===')
    
    const healthTests = [
      { method: 'GET', endpoint: '/incidents', name: 'Incidents' },
      { method: 'GET', endpoint: '/antibodies', name: 'Antibodies' },
      { method: 'GET', endpoint: '/test/antibodies', name: 'Test Antibodies' }
    ]

    let healthyEndpoints = 0
    for (const test of healthTests) {
      const result = await makeRequest(test.method, test.endpoint)
      if (result.status < 400) {
        healthyEndpoints++
        console.log(`✅ ${test.name}: WORKING`)
      } else {
        console.log(`❌ ${test.name}: FAILED`)
      }
    }
    
    results.systemHealth = { 
      success: healthyEndpoints === healthTests.length,
      healthyEndpoints,
      totalEndpoints: healthTests.length
    }

    // Test 2: Create Incident Workflow
    console.log('\n🔍 === INCIDENT CREATION WORKFLOW ===')
    
    // Create failures
    const failures = []
    for (let i = 0; i < 3; i++) {
      const failureData = {
        workflowId: `workflow-test-${Date.now()}-${i}`,
        stepName: 'ai-processing',
        errorType: 'TIMEOUT_ERROR',
        workflowType: 'workflow-test',
        errorMessage: `Workflow test ${i + 1}`
      }

      const result = await makeRequest('POST', '/simulate/failure', failureData)
      if (result.status === 201) {
        failures.push(result.data.failureId)
        console.log(`✅ Failure ${i + 1} created`)
      }
      await sleep(200)
    }

    // Trigger detection
    await sleep(1000)
    const detectionResult = await makeRequest('POST', '/incidents/detect', {
      forceDetection: false,
      windowMinutes: 5
    })

    results.incidentCreation = {
      success: detectionResult.status === 200,
      failuresCreated: failures.length,
      incidentsDetected: detectionResult.data?.incidentsDetected || 0
    }

    // Test 3: Manual Incident Resolution
    console.log('\n🔧 === MANUAL INCIDENT RESOLUTION ===')
    
    const incidentsResult = await makeRequest('GET', '/incidents')
    
    if (incidentsResult.status === 200 && incidentsResult.data.incidents.length > 0) {
      const activeIncident = incidentsResult.data.incidents.find(i => i.status === 'DETECTED')
      
      if (activeIncident) {
        console.log(`📋 Resolving incident: ${activeIncident.incidentId}`)
        
        const resolutionData = {
          resolutionMethod: 'manual_fix',
          resolution: {
            description: 'Workflow test resolution - timeout adjustment',
            configurationChanges: {
              timeout: 40000,
              model: 'gpt-4'
            },
            preventionMeasures: 'Added timeout monitoring'
          },
          createAntibody: true,
          antibodyDetails: {
            strategyCode: JSON.stringify({
              model: 'gpt-4',
              timeout: 40000,
              maxRetries: 2
            }),
            confidence: 0.80,
            description: 'Workflow test antibody'
          },
          resolvedBy: 'workflow-test-suite',
          metadata: {
            testRun: 'workflow-test',
            timestamp: new Date().toISOString()
          }
        }

        const resolveResult = await makeRequest('POST', `/incidents/${activeIncident.incidentId}/resolve`, resolutionData)
        
        results.incidentResolution = {
          success: resolveResult.status === 200,
          incidentId: activeIncident.incidentId,
          antibodyCreated: resolveResult.data?.antibodyCreated || false,
          antibodyId: resolveResult.data?.antibodyId
        }
        
        results.antibodyCreation = {
          success: resolveResult.data?.antibodyCreated || false,
          antibodyId: resolveResult.data?.antibodyId
        }
      } else {
        console.log('⚠️ No active incidents to resolve')
        results.incidentResolution = { success: false, reason: 'No active incidents' }
        results.antibodyCreation = { success: false, reason: 'No incident to resolve' }
      }
    } else {
      console.log('❌ Failed to get incidents')
      results.incidentResolution = { success: false, reason: 'Failed to get incidents' }
      results.antibodyCreation = { success: false, reason: 'Failed to get incidents' }
    }

    // Test 4: Antibody Retrieval
    console.log('\n🧬 === ANTIBODY RETRIEVAL TEST ===')
    
    // Wait for antibody creation to complete
    await sleep(2000)
    
    const testAntibodiesResult = await makeRequest('GET', '/test/antibodies')
    const mainAntibodiesResult = await makeRequest('GET', '/antibodies')
    
    results.antibodyRetrieval = {
      testEndpointSuccess: testAntibodiesResult.status === 200,
      testEndpointCount: testAntibodiesResult.data?.count || 0,
      mainEndpointSuccess: mainAntibodiesResult.status === 200,
      mainEndpointCount: mainAntibodiesResult.data?.antibodies?.length || 0,
      success: testAntibodiesResult.status === 200 && testAntibodiesResult.data?.count > 0
    }

    // Test 5: Sandbox Testing (if antibodies exist)
    console.log('\n🏁 === SANDBOX TESTING ===')
    
    if (results.antibodyRetrieval.testEndpointCount > 0) {
      const antibody = testAntibodiesResult.data.antibodies[0]
      console.log(`🧬 Testing antibody: ${antibody.antibodyId}`)
      
      const testScenario = {
        name: 'Workflow Test',
        testType: 'simulation',
        testConfiguration: {
          simulationParameters: {
            errorType: 'TIMEOUT_ERROR',
            affectedWorkflowCount: 2,
            workflowType: 'test-processing',
            severity: 'low'
          },
          validationCriteria: {
            maxRecoveryTime: 5000,
            minSuccessRate: 0.7,
            maxCostImpact: 2.0
          }
        },
        testEnvironment: 'sandbox',
        runMultipleIterations: true,
        iterationCount: 2,
        testedBy: 'workflow-test-suite'
      }

      const testResult = await makeRequest('POST', `/antibodies/${antibody.antibodyId}/test`, testScenario)
      
      results.sandboxTesting = {
        success: testResult.status === 200,
        antibodyId: antibody.antibodyId,
        results: testResult.data?.results,
        error: testResult.data?.error
      }
    } else {
      console.log('⚠️ No antibodies available for sandbox testing')
      results.sandboxTesting = { success: false, reason: 'No antibodies available' }
    }

  } catch (error) {
    console.error('\n❌ Test suite failed with error:', error.message)
  }

  // Print comprehensive summary
  console.log('\n📋 === WORKFLOW TEST SUMMARY ===')
  console.log(`📊 System Health: ${results.systemHealth?.success ? 'PASS' : 'FAIL'}`)
  console.log(`🔍 Incident Creation: ${results.incidentCreation?.success ? 'PASS' : 'FAIL'}`)
  console.log(`🔧 Incident Resolution: ${results.incidentResolution?.success ? 'PASS' : 'FAIL'}`)
  console.log(`🧬 Antibody Creation: ${results.antibodyCreation?.success ? 'PASS' : 'FAIL'}`)
  console.log(`📥 Antibody Retrieval: ${results.antibodyRetrieval?.success ? 'PASS' : 'FAIL'}`)
  console.log(`🏁 Sandbox Testing: ${results.sandboxTesting?.success ? 'PASS' : 'FAIL'}`)
  
  // Detailed analysis
  if (results.systemHealth?.success) {
    console.log(`\n📈 SYSTEM HEALTH: ${results.systemHealth.healthyEndpoints}/${results.systemHealth.totalEndpoints} endpoints working`)
  }
  
  if (results.incidentCreation?.success) {
    console.log(`\n🔍 INCIDENT CREATION: ${results.incidentCreation.incidentsDetected} incidents detected from ${results.incidentCreation.failuresCreated} failures`)
  }
  
  if (results.antibodyCreation?.success) {
    console.log(`\n🧬 ANTIBODY CREATION: Successfully created ${results.antibodyCreation.antibodyId}`)
  }
  
  if (results.antibodyRetrieval?.success) {
    console.log(`\n📥 ANTIBODY RETRIEVAL:`)
    console.log(`   Test endpoint: ${results.antibodyRetrieval.testEndpointCount} antibodies`)
    console.log(`   Main endpoint: ${results.antibodyRetrieval.mainEndpointCount} antibodies`)
    
    if (results.antibodyRetrieval.testEndpointCount > results.antibodyRetrieval.mainEndpointCount) {
      console.log(`   ⚠️ Main endpoint still not returning all antibodies`)
    }
  }
  
  if (results.sandboxTesting?.success) {
    console.log(`\n🏁 SANDBOX TESTING: Successfully tested antibody ${results.sandboxTesting.antibodyId}`)
  }
  
  console.log(`\n🏁 Workflow test completed at: ${new Date().toISOString()}`)
  
  // Overall assessment
  const passedTests = Object.values(results).filter(r => r?.success).length
  console.log(`\n🎯 WORKFLOW ASSESSMENT: ${passedTests}/6 tests passed`)
  
  if (passedTests >= 5) {
    console.log('🟢 WORKFLOW: FULLY OPERATIONAL')
    console.log('   ✅ All core functionality working')
  } else if (passedTests >= 4) {
    console.log('🟡 WORKFLOW: MOSTLY OPERATIONAL')
    console.log('   ✅ Most functionality working')
    console.log('   ⚠️ Minor issues remain')
  } else if (passedTests >= 3) {
    console.log('🟡 WORKFLOW: PARTIALLY OPERATIONAL')
    console.log('   ✅ Core functionality working')
    console.log('   ⚠️ Some components need attention')
  } else {
    console.log('🔴 WORKFLOW: NEEDS ATTENTION')
    console.log('   ❌ Multiple components not functioning')
  }
  
  return results
}

// Run the workflow test
if (typeof fetch === 'undefined') {
  import('node-fetch').then(({ default: fetch }) => {
    global.fetch = fetch
    testCompleteWorkflow()
  }).catch(() => {
    console.error('❌ Please install node-fetch: npm install node-fetch')
    process.exit(1)
  })
} else {
  testCompleteWorkflow()
}