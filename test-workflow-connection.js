#!/usr/bin/env node

/**
 * Test to verify the incident-management workflow is now properly connected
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

  try {
    const response = await fetch(url, options)
    const data = await response.json()
    
    console.log(`✅ Status: ${response.status}`)
    return { status: response.status, data }
  } catch (error) {
    console.error(`❌ Request failed:`, error.message)
    return { status: 500, error: error.message }
  }
}

async function testWorkflowConnection() {
  console.log('🔗 === TESTING WORKFLOW CONNECTION ===')
  console.log(`🌐 Testing against: ${BASE_URL}`)
  console.log(`📅 Started at: ${new Date().toISOString()}`)
  
  console.log('\n🎯 Testing incident-management workflow connectivity...')
  
  // Test 1: Create failures to trigger the workflow
  console.log('\n1. Creating test failures:')
  const failures = []
  for (let i = 0; i < 3; i++) {
    const failureData = {
      workflowId: `connection-test-${Date.now()}-${i}`,
      stepName: 'ai-processing',
      errorType: 'TIMEOUT_ERROR',
      workflowType: 'connection-test',
      errorMessage: `Connection test failure ${i + 1}`
    }

    const result = await makeRequest('POST', '/simulate/failure', failureData)
    if (result.status === 201) {
      failures.push(result.data.failureId)
      console.log(`  ✅ Failure ${i + 1} created`)
    }
  }

  // Test 2: Trigger incident detection (should start the workflow)
  console.log('\n2. Triggering incident detection:')
  const detectionResult = await makeRequest('POST', '/incidents/detect', {
    forceDetection: false,
    windowMinutes: 5
  })

  if (detectionResult.status === 200) {
    console.log(`✅ Detection triggered: ${detectionResult.data.incidentsDetected} incidents`)
    
    // Test 3: Check if incidents are created
    console.log('\n3. Checking incident creation:')
    const incidentsResult = await makeRequest('GET', '/incidents')
    
    if (incidentsResult.status === 200) {
      const recentIncidents = incidentsResult.data.incidents.filter(i => 
        i.affectedWorkflowType === 'connection-test'
      )
      
      console.log(`📊 Found ${recentIncidents.length} connection-test incidents`)
      
      if (recentIncidents.length > 0) {
        const incident = recentIncidents[0]
        console.log(`  📋 Incident ID: ${incident.incidentId}`)
        console.log(`  📊 Status: ${incident.status}`)
        console.log(`  🔗 Affected Workflows: ${incident.affectedWorkflowIds.length}`)
        
        // Wait a moment to see if workflow progresses automatically
        console.log('\n4. Waiting for workflow progression...')
        await new Promise(resolve => setTimeout(resolve, 10000))
        
        // Check status again
        const updatedIncidentsResult = await makeRequest('GET', '/incidents')
        if (updatedIncidentsResult.status === 200) {
          const updatedIncident = updatedIncidentsResult.data.incidents.find(i => 
            i.incidentId === incident.incidentId
          )
          
          if (updatedIncident) {
            console.log(`  📊 Updated Status: ${updatedIncident.status}`)
            
            if (updatedIncident.status !== incident.status) {
              console.log('🎉 WORKFLOW CONNECTED! Status changed automatically')
              return { connected: true, statusChanged: true }
            } else if (updatedIncident.status === 'DETECTED') {
              console.log('⚠️ Workflow partially connected - incident detected but not progressing')
              return { connected: true, statusChanged: false }
            }
          }
        }
      } else {
        console.log('❌ No incidents created - workflow not connected')
        return { connected: false }
      }
    }
  } else {
    console.log('❌ Detection failed - workflow not connected')
    return { connected: false }
  }
  
  return { connected: false }
}

// Run the test
if (typeof fetch === 'undefined') {
  import('node-fetch').then(({ default: fetch }) => {
    global.fetch = fetch
    testWorkflowConnection().then(result => {
      console.log('\n🏁 === TEST COMPLETE ===')
      if (result.connected) {
        if (result.statusChanged) {
          console.log('🟢 WORKFLOW FULLY CONNECTED')
          console.log('   ✅ Incidents detected')
          console.log('   ✅ Automatic progression working')
        } else {
          console.log('🟡 WORKFLOW PARTIALLY CONNECTED')
          console.log('   ✅ Incidents detected')
          console.log('   ⚠️ Manual progression only')
        }
      } else {
        console.log('🔴 WORKFLOW NOT CONNECTED')
        console.log('   ❌ Check flow definitions')
      }
    })
  }).catch(() => {
    console.error('❌ Please install node-fetch: npm install node-fetch')
    process.exit(1)
  })
} else {
  testWorkflowConnection()
}