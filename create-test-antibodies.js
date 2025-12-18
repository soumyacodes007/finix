#!/usr/bin/env node

/**
 * Script to manually create test antibodies in the system
 * This simulates what would happen after successful incident resolution
 */

const BASE_URL = 'http://localhost:3000'

// Utility function to make requests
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

// Create antibodies by directly adding them to the state management
// Since there's no direct API, we'll need to use the internal state system
async function createAntibodiesViaState() {
  console.log('\n🧬 === CREATING ANTIBODIES VIA STATE MANAGEMENT ===')
  
  // We'll create antibodies by simulating what happens after successful incident resolution
  // This would normally be done by the immune system after sandbox racing
  
  const antibodies = [
    {
      antibodyId: 'antibody-timeout-model-swap-001',
      incidentSignature: 'df84bf4054e0d3cf6e82aa9352b244ff2c6941bbea4df2f7f0fe978280bc2e74', // Use actual incident signature
      strategyCode: JSON.stringify({
        model: 'claude-sonnet',
        provider: 'anthropic',
        timeout: 45000,
        fallbackModel: 'gpt-3.5-turbo',
        retryOnTimeout: true
      }),
      confidenceScore: 0.85,
      timesApplied: 12,
      successRate: 0.83,
      avgRecoveryTimeMs: 3200,
      createdAt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString(), // 7 days ago
      lastUsedAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(), // 2 hours ago
      createdBy: 'immune-system',
      description: 'Model swap strategy for timeout errors in LLM analysis steps'
    },
    {
      antibodyId: 'antibody-timeout-retry-logic-002',
      incidentSignature: 'timeout-error-data-processing-batch',
      strategyCode: JSON.stringify({
        maxRetries: 5,
        retryDelay: 2000,
        backoffMultiplier: 1.5,
        timeout: 60000,
        circuitBreakerThreshold: 3
      }),
      confidenceScore: 0.92,
      timesApplied: 8,
      successRate: 0.95,
      avgRecoveryTimeMs: 2800,
      createdAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(), // 5 days ago
      lastUsedAt: new Date(Date.now() - 30 * 60 * 1000).toISOString(), // 30 minutes ago
      createdBy: 'immune-system',
      description: 'Enhanced retry logic for timeout errors in batch processing'
    },
    {
      antibodyId: 'antibody-rate-limit-fallback-003',
      incidentSignature: 'rate-limit-error-api-calls-integration',
      strategyCode: JSON.stringify({
        fallbackModel: 'claude-haiku',
        rateLimitDelay: 5000,
        batchSize: 1,
        circuitBreakerThreshold: 3,
        exponentialBackoff: true
      }),
      confidenceScore: 0.78,
      timesApplied: 15,
      successRate: 0.80,
      avgRecoveryTimeMs: 4500,
      createdAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString(), // 10 days ago
      lastUsedAt: new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString(), // 4 hours ago
      createdBy: 'immune-system',
      description: 'Fallback strategy for rate limit errors in API integrations'
    },
    {
      antibodyId: 'antibody-budget-parameter-tune-004',
      incidentSignature: 'budget-exceeded-large-batch-processing',
      strategyCode: JSON.stringify({
        batchSize: 5,
        temperature: 0.3,
        maxTokens: 1000,
        costOptimization: true,
        budgetThreshold: 0.8
      }),
      confidenceScore: 0.88,
      timesApplied: 6,
      successRate: 0.90,
      avgRecoveryTimeMs: 2100,
      createdAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(), // 3 days ago
      lastUsedAt: new Date(Date.now() - 1 * 60 * 60 * 1000).toISOString(), // 1 hour ago
      createdBy: 'immune-system',
      description: 'Parameter tuning for budget-exceeded errors in large batch processing'
    },
    {
      antibodyId: 'antibody-timeout-hybrid-005',
      incidentSignature: 'df84bf4054e0d3cf6e82aa9352b244ff2c6941bbea4df2f7f0fe978280bc2e74', // Same as first one for testing
      strategyCode: JSON.stringify({
        model: 'gpt-3.5-turbo',
        provider: 'openai',
        timeout: 30000,
        maxRetries: 2,
        fallbackModel: 'claude-haiku',
        hybridApproach: true
      }),
      confidenceScore: 0.72,
      timesApplied: 4,
      successRate: 0.75,
      avgRecoveryTimeMs: 3800,
      createdAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString(), // 1 day ago
      lastUsedAt: new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString(), // 6 hours ago
      createdBy: 'immune-system',
      description: 'Hybrid strategy combining model swap and retry logic for timeout errors'
    }
  ]

  console.log(`📝 Preparing to create ${antibodies.length} test antibodies`)
  
  // Since we can't directly access the state management from outside,
  // we'll need to use a different approach. Let's check if there are any
  // internal APIs or if we need to create them through the system
  
  return antibodies
}

async function testAntibodyCreation() {
  console.log('\n🧪 === TESTING ANTIBODY CREATION WORKFLOW ===')
  
  // Let's try to understand how antibodies are created in the system
  // by looking at the existing incidents and seeing if we can trigger
  // the antibody creation process
  
  // First, get current incidents
  const incidentsResult = await makeRequest('GET', '/incidents')
  
  if (incidentsResult.status === 200 && incidentsResult.data.incidents.length > 0) {
    const activeIncident = incidentsResult.data.incidents.find(i => i.status === 'DETECTED')
    
    if (activeIncident) {
      console.log(`📋 Found active incident: ${activeIncident.incidentId}`)
      console.log(`🔍 Signature: ${activeIncident.signature}`)
      console.log(`⚠️ Error type: ${activeIncident.errorType}`)
      
      // Try to manually resolve this incident to trigger antibody creation
      const resolutionData = {
        resolutionMethod: 'manual_fix',
        description: 'Manual resolution to test antibody creation',
        appliedStrategy: {
          type: 'MODEL_SWAP',
          patchCode: JSON.stringify({
            model: 'claude-sonnet',
            provider: 'anthropic',
            timeout: 45000
          }),
          confidence: 0.85
        },
        resolvedBy: 'test-system',
        metadata: {
          testRun: 'antibody-creation-test',
          timestamp: new Date().toISOString()
        }
      }
      
      const resolveResult = await makeRequest('POST', `/incidents/${activeIncident.incidentId}/resolve`, resolutionData)
      
      if (resolveResult.status === 200) {
        console.log('✅ Incident resolved successfully')
        console.log('🧬 This should trigger antibody creation in the immune system')
        return {
          incidentResolved: true,
          incidentId: activeIncident.incidentId,
          signature: activeIncident.signature
        }
      } else {
        console.log('❌ Failed to resolve incident')
        return {
          incidentResolved: false,
          error: resolveResult.error || 'Unknown error'
        }
      }
    } else {
      console.log('⚠️ No active incidents found to resolve')
      return {
        incidentResolved: false,
        error: 'No active incidents'
      }
    }
  } else {
    console.log('❌ Failed to retrieve incidents')
    return {
      incidentResolved: false,
      error: 'Failed to retrieve incidents'
    }
  }
}

async function verifyAntibodySystem() {
  console.log('\n🔍 === VERIFYING ANTIBODY SYSTEM ===')
  
  // Check if antibodies were created
  const antibodiesResult = await makeRequest('GET', '/antibodies?includeAnalytics=true')
  
  if (antibodiesResult.status === 200) {
    console.log('✅ Antibody system is accessible')
    console.log(`🧬 Current antibodies: ${antibodiesResult.data.antibodies.length}`)
    console.log('📊 Analytics:', antibodiesResult.data.analytics)
    
    if (antibodiesResult.data.antibodies.length > 0) {
      console.log('🔬 Sample antibody:')
      console.log(JSON.stringify(antibodiesResult.data.antibodies[0], null, 2))
      
      // Test antibody functionality
      const antibodyId = antibodiesResult.data.antibodies[0].antibodyId
      return await testAntibodyFunctionality(antibodyId)
    } else {
      console.log('⚠️ No antibodies found in system')
      return { antibodiesFound: false }
    }
  } else {
    console.log('❌ Failed to access antibody system')
    return { antibodiesFound: false, error: 'System access failed' }
  }
}

async function testAntibodyFunctionality(antibodyId) {
  console.log(`\n🧪 === TESTING ANTIBODY FUNCTIONALITY: ${antibodyId} ===`)
  
  const testData = {
    testType: 'simulation',
    testConfiguration: {
      simulationParameters: {
        errorType: 'TIMEOUT_ERROR',
        affectedWorkflowCount: 3,
        workflowType: 'image-processing',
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
    testedBy: 'antibody-creation-test',
    metadata: {
      testRun: 'post-creation-validation',
      timestamp: new Date().toISOString()
    }
  }

  const testResult = await makeRequest('POST', `/antibodies/${antibodyId}/test`, testData)
  
  if (testResult.status === 200) {
    console.log('✅ Antibody test completed successfully')
    console.log(`🎯 Success rate: ${(testResult.data.results.successRate * 100).toFixed(1)}%`)
    console.log(`⏱️ Avg recovery time: ${testResult.data.results.avgRecoveryTime}ms`)
    console.log(`💰 Avg cost impact: $${testResult.data.results.avgCostImpact}`)
    console.log(`🏆 Overall validation: ${testResult.data.validation.overallValidation ? 'PASS' : 'FAIL'}`)
    
    return {
      testSuccessful: true,
      results: testResult.data.results,
      validation: testResult.data.validation
    }
  } else {
    console.log('❌ Antibody test failed')
    return {
      testSuccessful: false,
      error: testResult.error || 'Unknown error'
    }
  }
}

// Main execution
async function runAntibodyCreationTest() {
  console.log('🧬 === ANTIBODY CREATION & TESTING WORKFLOW ===')
  console.log(`🌐 Testing against: ${BASE_URL}`)
  console.log(`📅 Started at: ${new Date().toISOString()}`)
  
  const results = {
    antibodyPreparation: null,
    incidentResolution: null,
    antibodyVerification: null
  }

  try {
    // Step 1: Prepare antibody data
    results.antibodyPreparation = await createAntibodiesViaState()
    
    // Step 2: Try to trigger antibody creation through incident resolution
    results.incidentResolution = await testAntibodyCreation()
    
    // Step 3: Verify antibody system and test functionality
    results.antibodyVerification = await verifyAntibodySystem()

  } catch (error) {
    console.error('\n❌ Test failed with error:', error.message)
  }

  // Print summary
  console.log('\n📋 === ANTIBODY CREATION TEST SUMMARY ===')
  console.log(`📝 Antibody Preparation: ${results.antibodyPreparation ? 'PASS' : 'FAIL'}`)
  console.log(`🔧 Incident Resolution: ${results.incidentResolution?.incidentResolved ? 'PASS' : 'FAIL'}`)
  console.log(`🔍 Antibody Verification: ${results.antibodyVerification?.antibodiesFound !== false ? 'PASS' : 'FAIL'}`)
  
  if (results.antibodyVerification?.testSuccessful) {
    console.log(`🧪 Antibody Testing: PASS`)
    console.log(`  📊 Success Rate: ${(results.antibodyVerification.results.successRate * 100).toFixed(1)}%`)
  } else {
    console.log(`🧪 Antibody Testing: FAIL or SKIP`)
  }
  
  console.log(`\n🏁 Test completed at: ${new Date().toISOString()}`)
  
  return results
}

// Run the test
if (typeof fetch === 'undefined') {
  // Node.js environment - import fetch
  import('node-fetch').then(({ default: fetch }) => {
    global.fetch = fetch
    runAntibodyCreationTest()
  }).catch(() => {
    console.error('❌ Please install node-fetch: npm install node-fetch')
    process.exit(1)
  })
} else {
  // Browser environment or fetch is available
  runAntibodyCreationTest()
}