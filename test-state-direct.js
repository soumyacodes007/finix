#!/usr/bin/env node

/**
 * Test to directly check state management for antibodies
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

async function testDirectStateAccess() {
  console.log('🔍 === TESTING DIRECT STATE ACCESS ===')
  
  // Let's create a simple test antibody directly through a custom endpoint
  // First, let me check if we can create a simple test endpoint to debug this
  
  console.log('\n1️⃣ Testing antibody creation with known ID...')
  
  // Get incidents to see the created antibody IDs
  const incidentsResult = await makeRequest('GET', '/incidents')
  
  if (incidentsResult.status === 200) {
    const resolvedIncidents = incidentsResult.data.incidents.filter(i => i.status === 'RESOLVED' && i.createdAntibodyId)
    
    if (resolvedIncidents.length > 0) {
      console.log(`\n📋 Found ${resolvedIncidents.length} resolved incidents with antibodies:`)
      resolvedIncidents.forEach((incident, index) => {
        console.log(`  ${index + 1}. Incident: ${incident.incidentId}`)
        console.log(`     Antibody ID: ${incident.createdAntibodyId}`)
        console.log(`     Signature: ${incident.signature}`)
      })
      
      // Now let's try to get antibodies by specific signature
      const firstIncident = resolvedIncidents[0]
      console.log(`\n2️⃣ Testing antibody retrieval by signature: ${firstIncident.signature}`)
      
      const antibodiesBySignatureResult = await makeRequest('GET', `/antibodies?incidentSignature=${encodeURIComponent(firstIncident.signature)}`)
      
      if (antibodiesBySignatureResult.status === 200) {
        if (antibodiesBySignatureResult.data.antibodies.length > 0) {
          console.log('✅ SUCCESS: Found antibody by signature!')
          return { success: true, method: 'signature_filter' }
        } else {
          console.log('❌ No antibodies found even with signature filter')
        }
      }
      
      // Let's try a different approach - check if there's a timing issue
      console.log('\n3️⃣ Testing with longer wait time...')
      
      // Create a new incident and antibody
      const failureData = {
        workflowId: `state-test-workflow-${Date.now()}`,
        stepName: 'state-test-step',
        errorType: 'TIMEOUT_ERROR',
        workflowType: 'state-test',
        errorMessage: 'State test failure'
      }
      
      // Create 3 failures
      for (let i = 0; i < 3; i++) {
        await makeRequest('POST', '/simulate/failure', {
          ...failureData,
          workflowId: `${failureData.workflowId}-${i}`
        })
      }
      
      // Trigger incident detection
      await new Promise(resolve => setTimeout(resolve, 1000))
      const detectionResult = await makeRequest('POST', '/incidents/detect', { forceDetection: false, windowMinutes: 5 })
      
      if (detectionResult.status === 200 && detectionResult.data.incidentsDetected > 0) {
        console.log('✅ New incident created for testing')
        
        // Get the new incident
        await new Promise(resolve => setTimeout(resolve, 1000))
        const newIncidentsResult = await makeRequest('GET', '/incidents')
        
        if (newIncidentsResult.status === 200) {
          const newActiveIncident = newIncidentsResult.data.incidents.find(i => i.status === 'DETECTED' && i.affectedWorkflowType === 'state-test')
          
          if (newActiveIncident) {
            console.log(`📋 Found new test incident: ${newActiveIncident.incidentId}`)
            
            // Resolve with antibody
            const resolutionData = {
              resolutionMethod: 'manual_fix',
              resolution: {
                description: 'State test resolution',
                configurationChanges: { timeout: 45000 }
              },
              createAntibody: true,
              antibodyDetails: {
                strategyCode: JSON.stringify({ timeout: 45000, stateTest: true }),
                confidence: 0.95,
                description: 'State test antibody'
              },
              resolvedBy: 'state-test',
              metadata: { stateTest: true }
            }
            
            const resolveResult = await makeRequest('POST', `/incidents/${newActiveIncident.incidentId}/resolve`, resolutionData)
            
            if (resolveResult.status === 200) {
              console.log(`✅ New incident resolved, antibody ID: ${resolveResult.data.antibodyId}`)
              
              // Wait longer and check multiple times
              for (let attempt = 1; attempt <= 5; attempt++) {
                console.log(`\n4️⃣ Attempt ${attempt}: Checking antibodies after ${attempt * 2} seconds...`)
                await new Promise(resolve => setTimeout(resolve, 2000))
                
                const checkResult = await makeRequest('GET', '/antibodies?includeAnalytics=true')
                
                if (checkResult.status === 200 && checkResult.data.antibodies.length > 0) {
                  console.log(`✅ SUCCESS: Found ${checkResult.data.antibodies.length} antibodies on attempt ${attempt}!`)
                  return { success: true, method: 'delayed_retrieval', attempt }
                }
              }
              
              console.log('❌ Still no antibodies found after multiple attempts')
              return { success: false, issue: 'persistent_retrieval_failure' }
            }
          }
        }
      }
    } else {
      console.log('⚠️ No resolved incidents with antibodies found')
    }
  }
  
  return { success: false, issue: 'no_test_data' }
}

// Run the test
if (typeof fetch === 'undefined') {
  import('node-fetch').then(({ default: fetch }) => {
    global.fetch = fetch
    testDirectStateAccess().then(result => {
      console.log('\n📋 STATE TEST RESULT:', result)
    })
  }).catch(() => {
    console.error('❌ Please install node-fetch: npm install node-fetch')
    process.exit(1)
  })
} else {
  testDirectStateAccess().then(result => {
    console.log('\n📋 STATE TEST RESULT:', result)
  })
}