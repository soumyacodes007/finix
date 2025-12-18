#!/usr/bin/env node

/**
 * Script to connect Petstore workflow with AI Incident Commander
 * Makes petstore orders fail and trigger incident detection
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
    console.log('📥 Response:', JSON.stringify(data, null, 2))
    
    return { status: response.status, data }
  } catch (error) {
    console.error(`❌ Request failed:`, error.message)
    return { status: 500, error: error.message }
  }
}

async function connectPetstoreToIncidents() {
  console.log('🔗 === CONNECTING PETSTORE TO AI INCIDENT COMMANDER ===')
  
  // Step 1: Create some petstore orders (normal workflow)
  console.log('\n1. Creating petstore orders...')
  
  const orders = []
  for (let i = 0; i < 3; i++) {
    const orderData = {
      pet: {
        name: `TestPet${i + 1}`,
        photoUrl: `https://example.com/pet${i + 1}.jpg`
      },
      foodOrder: {
        quantity: Math.floor(Math.random() * 10) + 1
      }
    }

    const result = await makeRequest('POST', '/basic-tutorial', orderData)
    if (result.status === 200) {
      orders.push(result.data)
      console.log(`✅ Order ${i + 1} created for ${orderData.pet.name}`)
    }
  }

  // Step 2: Simulate failures in the petstore workflow
  console.log('\n2. Simulating petstore workflow failures...')
  
  const failures = []
  for (let i = 0; i < 3; i++) {
    const failureData = {
      workflowId: `petstore-order-${Date.now()}-${i}`,
      stepName: 'process-food-order',
      errorType: 'TIMEOUT_ERROR',
      workflowType: 'petstore-workflow',
      errorMessage: `Petstore API timeout for order ${i + 1} - external service unavailable`
    }

    const result = await makeRequest('POST', '/simulate/failure', failureData)
    if (result.status === 201) {
      failures.push(result.data.failureId)
      console.log(`✅ Petstore failure ${i + 1} simulated`)
    }
  }

  // Step 3: Trigger incident detection
  console.log('\n3. Triggering incident detection for petstore failures...')
  
  const detectionResult = await makeRequest('POST', '/incidents/detect', {
    forceDetection: false,
    windowMinutes: 5
  })

  if (detectionResult.status === 200) {
    console.log(`✅ Incident detection completed`)
    console.log(`📊 Incidents detected: ${detectionResult.data.incidentsDetected}`)
    
    // Step 4: Show the connection
    console.log('\n4. Checking incidents for petstore workflows...')
    
    const incidentsResult = await makeRequest('GET', '/incidents')
    
    if (incidentsResult.status === 200) {
      const petstoreIncidents = incidentsResult.data.incidents.filter(i => 
        i.affectedWorkflowType === 'petstore-workflow'
      )
      
      console.log(`\n🎯 PETSTORE-INCIDENT CONNECTION ESTABLISHED!`)
      console.log(`📊 Found ${petstoreIncidents.length} petstore-related incidents`)
      
      for (const incident of petstoreIncidents) {
        console.log(`\n📋 Incident: ${incident.incidentId}`)
        console.log(`   Status: ${incident.status}`)
        console.log(`   Affected Workflows: ${incident.affectedWorkflowIds.length}`)
        console.log(`   Error Type: ${incident.errorType}`)
      }

      // Step 5: Resolve a petstore incident with antibody creation
      if (petstoreIncidents.length > 0) {
        const incident = petstoreIncidents[0]
        console.log(`\n5. Resolving petstore incident with AI antibody...`)
        
        const resolutionData = {
          resolutionMethod: 'manual_fix',
          resolution: {
            description: 'Petstore API timeout resolution - added retry logic and fallback service',
            configurationChanges: {
              timeout: 30000,
              retryAttempts: 3,
              fallbackService: 'backup-petstore-api'
            },
            preventionMeasures: 'Implemented circuit breaker pattern for external API calls'
          },
          createAntibody: true,
          antibodyDetails: {
            strategyCode: JSON.stringify({
              service: 'petstore-api',
              timeout: 30000,
              retryAttempts: 3,
              circuitBreaker: true,
              fallbackService: 'backup-petstore-api'
            }),
            confidence: 0.90,
            description: 'Petstore API resilience antibody with circuit breaker and fallback'
          },
          resolvedBy: 'petstore-incident-commander',
          metadata: {
            petstoreIntegration: 'true',
            timestamp: new Date().toISOString()
          }
        }

        const resolveResult = await makeRequest('POST', `/incidents/${incident.incidentId}/resolve`, resolutionData)
        
        if (resolveResult.status === 200) {
          console.log(`\n🎉 PETSTORE INCIDENT RESOLVED WITH AI ANTIBODY!`)
          console.log(`🧬 Antibody Created: ${resolveResult.data.antibodyId}`)
          console.log(`💰 Cost Saved: $${resolveResult.data.costImpact.saved}`)
          console.log(`🛡️ Cost Prevented: $${resolveResult.data.costImpact.prevented}`)
        }
      }
    }
  }

  console.log(`\n🔗 CONNECTION COMPLETE: Petstore ↔ AI Incident Commander`)
  console.log(`\n📋 DEMO FLOW NOW SHOWS:`)
  console.log(`   1. Petstore orders being processed`)
  console.log(`   2. Petstore API failures occurring`)
  console.log(`   3. AI Incident Commander detecting patterns`)
  console.log(`   4. Automatic incident creation`)
  console.log(`   5. AI-generated antibodies for petstore resilience`)
  console.log(`   6. Self-healing petstore infrastructure`)
}

// Run the connection
if (typeof fetch === 'undefined') {
  import('node-fetch').then(({ default: fetch }) => {
    global.fetch = fetch
    connectPetstoreToIncidents()
  }).catch(() => {
    console.error('❌ Please install node-fetch: npm install node-fetch')
    process.exit(1)
  })
} else {
  connectPetstoreToIncidents()
}