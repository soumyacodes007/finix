#!/usr/bin/env node

/**
 * Debug script to investigate antibody storage and retrieval issues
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

async function debugAntibodyIssue() {
  console.log('🔍 === DEBUGGING ANTIBODY STORAGE AND RETRIEVAL ===')
  
  // Step 1: Check current antibodies
  console.log('\n1️⃣ Checking current antibodies...')
  const antibodiesResult = await makeRequest('GET', '/antibodies?includeAnalytics=true')
  
  // Step 2: Get current incidents to find one to resolve
  console.log('\n2️⃣ Getting current incidents...')
  const incidentsResult = await makeRequest('GET', '/incidents')
  
  if (incidentsResult.status === 200 && incidentsResult.data.incidents.length > 0) {
    const activeIncident = incidentsResult.data.incidents.find(i => i.status === 'DETECTED')
    
    if (activeIncident) {
      console.log(`\n3️⃣ Found active incident: ${activeIncident.incidentId}`)
      
      // Step 3: Resolve incident with antibody creation
      const resolutionData = {
        resolutionMethod: 'manual_fix',
        resolution: {
          description: 'Debug test resolution to create antibody',
          configurationChanges: {
            timeout: 60000,
            model: 'claude-sonnet'
          }
        },
        createAntibody: true,
        antibodyDetails: {
          strategyCode: JSON.stringify({
            model: 'claude-sonnet',
            timeout: 60000,
            debugTest: true
          }),
          confidence: 0.90,
          description: 'Debug test antibody for storage verification'
        },
        resolvedBy: 'debug-test',
        metadata: {
          debugTest: true,
          timestamp: new Date().toISOString()
        }
      }
      
      console.log('\n4️⃣ Resolving incident with antibody creation...')
      const resolveResult = await makeRequest('POST', `/incidents/${activeIncident.incidentId}/resolve`, resolutionData)
      
      if (resolveResult.status === 200) {
        console.log(`✅ Incident resolved, antibody ID: ${resolveResult.data.antibodyId}`)
        
        // Step 4: Wait a moment and check antibodies again
        console.log('\n5️⃣ Waiting 3 seconds for state synchronization...')
        await sleep(3000)
        
        console.log('\n6️⃣ Checking antibodies after creation...')
        const antibodiesAfterResult = await makeRequest('GET', '/antibodies?includeAnalytics=true')
        
        if (antibodiesAfterResult.status === 200) {
          if (antibodiesAfterResult.data.antibodies.length > 0) {
            console.log('✅ SUCCESS: Antibody found after creation!')
            console.log(`🧬 Antibody count: ${antibodiesAfterResult.data.antibodies.length}`)
            
            // Step 5: Test the antibody
            const antibodyId = antibodiesAfterResult.data.antibodies[0].antibodyId
            console.log(`\n7️⃣ Testing antibody: ${antibodyId}`)
            
            const testData = {
              testType: 'simulation',
              testConfiguration: {
                simulationParameters: {
                  errorType: 'TIMEOUT_ERROR',
                  affectedWorkflowCount: 2,
                  workflowType: 'debug-test',
                  severity: 'low'
                }
              },
              testEnvironment: 'sandbox',
              runMultipleIterations: false,
              iterationCount: 1,
              testedBy: 'debug-test'
            }
            
            const testResult = await makeRequest('POST', `/antibodies/${antibodyId}/test`, testData)
            
            if (testResult.status === 200) {
              console.log('✅ SUCCESS: Antibody testing works!')
              console.log(`🎯 Success rate: ${(testResult.data.results.successRate * 100).toFixed(1)}%`)
              return { success: true, antibodyTested: true }
            } else {
              console.log('❌ Antibody testing failed')
              return { success: true, antibodyTested: false }
            }
          } else {
            console.log('❌ ISSUE: Antibody still not found after creation and wait')
            return { success: false, issue: 'antibody_not_retrievable' }
          }
        }
      } else {
        console.log('❌ Failed to resolve incident')
        return { success: false, issue: 'resolution_failed' }
      }
    } else {
      console.log('⚠️ No active incidents to resolve')
      
      // Create some failures and an incident for testing
      console.log('\n3️⃣ Creating test failures and incident...')
      
      for (let i = 0; i < 3; i++) {
        const failureData = {
          workflowId: `debug-workflow-${Date.now()}-${i}`,
          stepName: 'debug-step',
          errorType: 'TIMEOUT_ERROR',
          workflowType: 'debug-test',
          errorMessage: `Debug test failure #${i + 1}`
        }
        
        await makeRequest('POST', '/simulate/failure', failureData)
        await sleep(200)
      }
      
      // Trigger incident detection
      await sleep(1000)
      await makeRequest('POST', '/incidents/detect', { forceDetection: false, windowMinutes: 5 })
      
      // Try again
      await sleep(2000)
      return await debugAntibodyIssue()
    }
  } else {
    console.log('❌ Failed to get incidents')
    return { success: false, issue: 'incidents_unavailable' }
  }
}

// Run the debug
if (typeof fetch === 'undefined') {
  import('node-fetch').then(({ default: fetch }) => {
    global.fetch = fetch
    debugAntibodyIssue().then(result => {
      console.log('\n📋 DEBUG RESULT:', result)
    })
  }).catch(() => {
    console.error('❌ Please install node-fetch: npm install node-fetch')
    process.exit(1)
  })
} else {
  debugAntibodyIssue().then(result => {
    console.log('\n📋 DEBUG RESULT:', result)
  })
}