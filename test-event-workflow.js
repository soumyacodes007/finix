#!/usr/bin/env node

/**
 * Test to manually trigger the event-driven workflow
 * This will help us debug why incidents are stuck in DETECTED status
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

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

async function testEventWorkflow() {
  console.log('🔄 === TESTING EVENT-DRIVEN WORKFLOW ===')
  
  // Step 1: Check current incidents
  console.log('\n1️⃣ Checking current incidents...')
  const incidentsResult = await makeRequest('GET', '/incidents')
  
  if (incidentsResult.status === 200) {
    const activeIncidents = incidentsResult.data.incidents.filter(i => i.status === 'DETECTED')
    console.log(`📊 Found ${activeIncidents.length} active incidents in DETECTED status`)
    
    if (activeIncidents.length > 0) {
      const incident = activeIncidents[0]
      console.log(`🎯 Testing with incident: ${incident.incidentId}`)
      console.log(`   Signature: ${incident.signature}`)
      console.log(`   Error Type: ${incident.errorType}`)
      console.log(`   Affected Workflows: ${incident.affectedWorkflowIds.length}`)
      
      // Step 2: Try to manually trigger the pause orchestrator
      // Since we can't directly call event handlers, let's see if we can create
      // an API endpoint to manually trigger the next phase
      
      console.log('\n2️⃣ The issue is that event handlers are not automatically triggered')
      console.log('   This suggests the event system is not properly wired or running')
      console.log('   In a properly functioning system, the following should happen automatically:')
      console.log('   DETECTED → pause-orchestrator → RACING → strategy-generator → sandbox-orchestrator → RESOLVED')
      
      console.log('\n3️⃣ Let\'s test the antibody retrieval fix...')
      
      // Test the antibody retrieval fix
      const antibodiesResult = await makeRequest('GET', '/antibodies?includeAnalytics=true')
      
      if (antibodiesResult.status === 200) {
        if (antibodiesResult.data.antibodies.length > 0) {
          console.log(`✅ SUCCESS: Found ${antibodiesResult.data.antibodies.length} antibodies!`)
          console.log('🧬 Antibody retrieval fix worked!')
          
          // Test antibody functionality
          const antibody = antibodiesResult.data.antibodies[0]
          console.log(`\n4️⃣ Testing antibody: ${antibody.antibodyId}`)
          
          const testData = {
            testType: 'simulation',
            testConfiguration: {
              simulationParameters: {
                errorType: 'TIMEOUT_ERROR',
                affectedWorkflowCount: 2,
                workflowType: 'test-workflow',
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
            testedBy: 'event-workflow-test'
          }
          
          const testResult = await makeRequest('POST', `/antibodies/${antibody.antibodyId}/test`, testData)
          
          if (testResult.status === 200) {
            console.log('✅ SUCCESS: Antibody testing works!')
            console.log(`🎯 Success rate: ${(testResult.data.results.successRate * 100).toFixed(1)}%`)
            console.log(`⏱️ Avg recovery time: ${testResult.data.results.avgRecoveryTime}ms`)
            console.log(`💰 Avg cost impact: $${testResult.data.results.avgCostImpact}`)
            
            return {
              antibodyRetrievalFixed: true,
              antibodyTestingWorks: true,
              eventWorkflowIssue: 'Event handlers not automatically triggered'
            }
          } else {
            console.log('❌ Antibody testing failed')
            return {
              antibodyRetrievalFixed: true,
              antibodyTestingWorks: false,
              eventWorkflowIssue: 'Event handlers not automatically triggered'
            }
          }
        } else {
          console.log('⚠️ Still no antibodies found - retrieval fix may need more work')
          return {
            antibodyRetrievalFixed: false,
            eventWorkflowIssue: 'Event handlers not automatically triggered'
          }
        }
      }
    } else {
      console.log('⚠️ No active incidents found to test with')
      
      // Create a test incident
      console.log('\n2️⃣ Creating test incident for workflow testing...')
      
      // Create failures
      for (let i = 0; i < 3; i++) {
        const failureData = {
          workflowId: `event-test-workflow-${Date.now()}-${i}`,
          stepName: 'event-test-step',
          errorType: 'TIMEOUT_ERROR',
          workflowType: 'event-test',
          errorMessage: `Event workflow test failure #${i + 1}`
        }
        
        await makeRequest('POST', '/simulate/failure', failureData)
        await sleep(200)
      }
      
      // Trigger detection
      await sleep(1000)
      const detectionResult = await makeRequest('POST', '/incidents/detect', { forceDetection: false, windowMinutes: 5 })
      
      if (detectionResult.status === 200 && detectionResult.data.incidentsDetected > 0) {
        console.log('✅ Test incident created')
        
        // Wait and check if it progresses automatically
        console.log('\n3️⃣ Waiting 10 seconds to see if incident progresses automatically...')
        await sleep(10000)
        
        const updatedIncidentsResult = await makeRequest('GET', '/incidents')
        if (updatedIncidentsResult.status === 200) {
          const testIncident = updatedIncidentsResult.data.incidents.find(i => i.affectedWorkflowType === 'event-test')
          
          if (testIncident) {
            console.log(`📊 Test incident status: ${testIncident.status}`)
            
            if (testIncident.status === 'DETECTED') {
              console.log('❌ CONFIRMED: Event workflow is not progressing automatically')
              console.log('   Incident is stuck in DETECTED status')
              return {
                eventWorkflowIssue: 'Confirmed - incidents stuck in DETECTED status',
                automaticProgression: false
              }
            } else {
              console.log(`✅ Event workflow is working! Status progressed to: ${testIncident.status}`)
              return {
                eventWorkflowIssue: 'None - working correctly',
                automaticProgression: true
              }
            }
          }
        }
      }
    }
  }
  
  return {
    eventWorkflowIssue: 'Unable to test - no incidents available',
    testCompleted: false
  }
}

// Run the test
if (typeof fetch === 'undefined') {
  import('node-fetch').then(({ default: fetch }) => {
    global.fetch = fetch
    testEventWorkflow().then(result => {
      console.log('\n📋 EVENT WORKFLOW TEST RESULT:', result)
      
      // Provide recommendations
      console.log('\n💡 RECOMMENDATIONS:')
      if (result.antibodyRetrievalFixed) {
        console.log('✅ Antibody retrieval is now working')
      } else {
        console.log('🔧 Antibody retrieval still needs work')
      }
      
      if (result.eventWorkflowIssue && result.eventWorkflowIssue.includes('not automatically triggered')) {
        console.log('🔧 Event system needs debugging:')
        console.log('   - Check if cron jobs are running')
        console.log('   - Check if event handlers are properly subscribed')
        console.log('   - Check if Motia event bus is working')
        console.log('   - Consider manual event triggering as workaround')
      }
    })
  }).catch(() => {
    console.error('❌ Please install node-fetch: npm install node-fetch')
    process.exit(1)
  })
} else {
  testEventWorkflow().then(result => {
    console.log('\n📋 EVENT WORKFLOW TEST RESULT:', result)
  })
}