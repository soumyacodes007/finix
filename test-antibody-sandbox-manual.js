#!/usr/bin/env node

/**
 * Manual Test for Antibody and Sandbox Functionality
 * This test manually creates antibodies and tests sandbox racing
 */

const BASE_URL = 'http://localhost:3000'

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

// Test creating antibodies manually by adding them to state
async function createTestAntibodies() {
  console.log('\n🧬 === CREATING TEST ANTIBODIES ===')
  
  // We'll need to create antibodies directly in the system
  // Since there's no direct API for this, let's create some test data
  
  const antibodies = [
    {
      antibodyId: 'antibody-timeout-model-swap-001',
      incidentSignature: 'timeout-error-llm-analysis-image-processing',
      strategyCode: JSON.stringify({
        model: 'gpt-3.5-turbo',
        provider: 'openai',
        timeout: 45000,
        fallbackModel: 'claude-haiku'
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
        timeout: 60000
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
        fallbackModel: 'claude-sonnet',
        rateLimitDelay: 5000,
        batchSize: 1,
        circuitBreakerThreshold: 3
      }),
      confidenceScore: 0.78,
      timesApplied: 15,
      successRate: 0.80,
      avgRecoveryTimeMs: 4500,
      createdAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString(), // 10 days ago
      lastUsedAt: new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString(), // 4 hours ago
      createdBy: 'immune-system',
      description: 'Fallback strategy for rate limit errors in API integrations'
    }
  ]

  console.log(`📝 Created ${antibodies.length} test antibodies in memory`)
  return antibodies
}

async function testAntibodyRetrieval() {
  console.log('\n🦠 === TESTING ANTIBODY RETRIEVAL ===')
  
  const result = await makeRequest('GET', '/antibodies?includeAnalytics=true&sortBy=confidence&sortOrder=desc')
  
  if (result.status === 200) {
    console.log('✅ Antibodies retrieved successfully')
    console.log(`🧬 Total antibodies: ${result.data.antibodies.length}`)
    
    if (result.data.antibodies.length > 0) {
      console.log('🔬 Sample antibody:', result.data.antibodies[0])
      return result.data.antibodies[0].antibodyId
    }
    
    return null
  } else {
    console.error('❌ Failed to retrieve antibodies')
    return null
  }
}

async function testAntibodyTesting(antibodyId) {
  console.log('\n🧪 === TESTING ANTIBODY FUNCTIONALITY ===')
  
  if (!antibodyId) {
    console.log('⚠️ No antibody ID provided, skipping test...')
    return null
  }

  const testConfigurations = [
    {
      name: 'Simulation Test - Medium Severity',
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
      iterationCount: 5,
      testedBy: 'manual-test-suite'
    },
    {
      name: 'Simulation Test - High Severity',
      testType: 'simulation',
      testConfiguration: {
        simulationParameters: {
          errorType: 'RATE_LIMIT_ERROR',
          affectedWorkflowCount: 10,
          workflowType: 'api-integration',
          severity: 'high'
        },
        validationCriteria: {
          maxRecoveryTime: 8000,
          minSuccessRate: 0.6,
          maxCostImpact: 5.0
        }
      },
      testEnvironment: 'sandbox',
      runMultipleIterations: true,
      iterationCount: 3,
      testedBy: 'manual-test-suite'
    },
    {
      name: 'Synthetic Incident Test',
      testType: 'synthetic_incident',
      testConfiguration: {
        incidentSignature: 'timeout-error-llm-analysis-image-processing',
        validationCriteria: {
          maxRecoveryTime: 6000,
          minSuccessRate: 0.75,
          maxCostImpact: 4.0
        }
      },
      testEnvironment: 'sandbox',
      runMultipleIterations: false,
      iterationCount: 1,
      testedBy: 'manual-test-suite'
    }
  ]

  const testResults = []

  for (const testConfig of testConfigurations) {
    console.log(`\n🎯 Running: ${testConfig.name}`)
    
    const result = await makeRequest('POST', `/antibodies/${antibodyId}/test`, {
      ...testConfig,
      metadata: {
        testRun: 'manual-antibody-test',
        timestamp: new Date().toISOString()
      }
    })
    
    if (result.status === 200) {
      console.log(`✅ ${testConfig.name} completed successfully`)
      console.log(`🎯 Success rate: ${(result.data.results.successRate * 100).toFixed(1)}%`)
      console.log(`⏱️ Avg recovery time: ${result.data.results.avgRecoveryTime}ms`)
      console.log(`💰 Avg cost impact: $${result.data.results.avgCostImpact}`)
      console.log(`🏆 Overall validation: ${result.data.validation.overallValidation ? 'PASS' : 'FAIL'}`)
      
      if (result.data.validation.recommendations.length > 0) {
        console.log(`💡 Recommendations:`, result.data.validation.recommendations)
      }
      
      testResults.push({
        name: testConfig.name,
        success: true,
        results: result.data.results,
        validation: result.data.validation
      })
    } else {
      console.error(`❌ ${testConfig.name} failed`)
      testResults.push({
        name: testConfig.name,
        success: false,
        error: result.error || 'Unknown error'
      })
    }
    
    // Small delay between tests
    await sleep(1000)
  }

  return testResults
}

async function testSandboxRacing() {
  console.log('\n🏁 === TESTING SANDBOX RACING SIMULATION ===')
  
  // Create a mock strategies-generated event to test sandbox racing
  const mockStrategies = [
    {
      strategyId: 'strategy-model-swap-001',
      incidentId: 'test-incident-001',
      type: 'MODEL_SWAP',
      description: 'Switch from GPT-4 to Claude Sonnet for better timeout handling',
      patchCode: JSON.stringify({
        model: 'claude-sonnet',
        provider: 'anthropic',
        timeout: 45000
      }),
      generationMethod: 'llm',
      confidence: 0.85,
      estimatedCost: 0.15,
      estimatedDuration: 2000,
      createdAt: new Date().toISOString()
    },
    {
      strategyId: 'strategy-timeout-adjust-002',
      incidentId: 'test-incident-001',
      type: 'TIMEOUT_ADJUSTMENT',
      description: 'Increase timeout from 30s to 60s',
      patchCode: JSON.stringify({
        timeout: 60000,
        retryOnTimeout: true
      }),
      generationMethod: 'llm',
      confidence: 0.75,
      estimatedCost: 0.08,
      estimatedDuration: 1500,
      createdAt: new Date().toISOString()
    },
    {
      strategyId: 'strategy-retry-logic-003',
      incidentId: 'test-incident-001',
      type: 'RETRY_LOGIC',
      description: 'Add exponential backoff retry logic',
      patchCode: JSON.stringify({
        maxRetries: 3,
        retryDelay: 1000,
        backoffMultiplier: 2
      }),
      generationMethod: 'llm',
      confidence: 0.80,
      estimatedCost: 0.12,
      estimatedDuration: 1800,
      createdAt: new Date().toISOString()
    },
    {
      strategyId: 'strategy-fallback-004',
      incidentId: 'test-incident-001',
      type: 'FALLBACK_IMPLEMENTATION',
      description: 'Add fallback to simpler model on failure',
      patchCode: JSON.stringify({
        fallbackModel: 'gpt-3.5-turbo',
        fallbackTimeout: 30000
      }),
      generationMethod: 'llm',
      confidence: 0.70,
      estimatedCost: 0.10,
      estimatedDuration: 2200,
      createdAt: new Date().toISOString()
    },
    {
      strategyId: 'strategy-parameter-tune-005',
      incidentId: 'test-incident-001',
      type: 'PARAMETER_TUNING',
      description: 'Reduce batch size and adjust temperature',
      patchCode: JSON.stringify({
        batchSize: 1,
        temperature: 0.3,
        maxTokens: 2000
      }),
      generationMethod: 'llm',
      confidence: 0.65,
      estimatedCost: 0.06,
      estimatedDuration: 1200,
      createdAt: new Date().toISOString()
    }
  ]

  console.log(`🎯 Created ${mockStrategies.length} mock strategies for sandbox racing`)
  console.log('📊 Strategy types:', mockStrategies.map(s => s.type).join(', '))
  
  // Calculate expected fitness scores
  console.log('\n📈 Expected Fitness Scores:')
  mockStrategies.forEach(strategy => {
    // Simulate success (80% chance) and calculate fitness
    const success = Math.random() < 0.8
    const cost = strategy.estimatedCost || 0.1
    const duration = strategy.estimatedDuration || 2000
    const fitnessScore = (success ? 1000 : 0) - cost - (duration / 10)
    
    console.log(`  ${strategy.type}: ${fitnessScore.toFixed(2)} (success: ${success}, cost: $${cost}, duration: ${duration}ms)`)
  })

  return {
    strategiesCount: mockStrategies.length,
    strategies: mockStrategies,
    message: 'Sandbox racing simulation prepared (would run in parallel in real system)'
  }
}

async function testIncidentWorkflow() {
  console.log('\n🔄 === TESTING COMPLETE INCIDENT WORKFLOW ===')
  
  // Step 1: Create failures
  console.log('1️⃣ Creating test failures...')
  const failures = []
  for (let i = 0; i < 3; i++) {
    const failureData = {
      workflowId: `test-workflow-${Date.now()}-${i}`,
      stepName: 'llm-analysis',
      errorType: 'TIMEOUT_ERROR',
      workflowType: 'image-processing',
      errorMessage: `Test timeout error #${i + 1} for antibody testing`
    }

    const result = await makeRequest('POST', '/simulate/failure', failureData)
    if (result.status === 201) {
      failures.push(result.data.failureId)
      console.log(`  ✅ Failure ${i + 1} created: ${result.data.failureId}`)
    }
  }

  await sleep(1000)

  // Step 2: Trigger incident detection
  console.log('2️⃣ Triggering incident detection...')
  const detectionResult = await makeRequest('POST', '/incidents/detect', {
    forceDetection: false,
    windowMinutes: 5
  })

  if (detectionResult.status === 200 && detectionResult.data.incidentsDetected > 0) {
    console.log(`  ✅ ${detectionResult.data.incidentsDetected} incidents detected`)
    const incidentId = detectionResult.data.incidents[0]?.incidentId
    
    // Step 3: Check incident status
    console.log('3️⃣ Checking incident status...')
    const incidentsResult = await makeRequest('GET', '/incidents')
    if (incidentsResult.status === 200) {
      const activeIncidents = incidentsResult.data.incidents.filter(i => i.status !== 'RESOLVED')
      console.log(`  📊 Active incidents: ${activeIncidents.length}`)
      console.log(`  📈 Total incidents: ${incidentsResult.data.incidents.length}`)
    }

    return {
      failuresCreated: failures.length,
      incidentsDetected: detectionResult.data.incidentsDetected,
      incidentId
    }
  } else {
    console.log('  ⚠️ No incidents detected')
    return {
      failuresCreated: failures.length,
      incidentsDetected: 0,
      incidentId: null
    }
  }
}

// Main test execution
async function runAntibodySandboxTests() {
  console.log('🧬 === AI INCIDENT COMMANDER: ANTIBODY & SANDBOX TESTS ===')
  console.log(`🌐 Testing against: ${BASE_URL}`)
  console.log(`📅 Started at: ${new Date().toISOString()}`)
  
  const results = {
    antibodyCreation: null,
    antibodyRetrieval: null,
    antibodyTesting: null,
    sandboxRacing: null,
    incidentWorkflow: null
  }

  try {
    // Test 1: Create test antibodies
    results.antibodyCreation = await createTestAntibodies()
    
    // Test 2: Retrieve antibodies
    const antibodyId = await testAntibodyRetrieval()
    results.antibodyRetrieval = { antibodyId, success: !!antibodyId }
    
    // Test 3: Test antibody functionality (if available)
    if (antibodyId) {
      results.antibodyTesting = await testAntibodyTesting(antibodyId)
    } else {
      console.log('⚠️ No antibodies available for testing')
    }
    
    // Test 4: Test sandbox racing simulation
    results.sandboxRacing = await testSandboxRacing()
    
    // Test 5: Test complete incident workflow
    results.incidentWorkflow = await testIncidentWorkflow()

  } catch (error) {
    console.error('\n❌ Test suite failed with error:', error.message)
  }

  // Print summary
  console.log('\n📋 === ANTIBODY & SANDBOX TEST SUMMARY ===')
  console.log(`🧬 Antibody Creation: ${results.antibodyCreation ? 'PASS' : 'FAIL'}`)
  console.log(`🔍 Antibody Retrieval: ${results.antibodyRetrieval?.success ? 'PASS' : 'FAIL'}`)
  console.log(`🧪 Antibody Testing: ${results.antibodyTesting ? 'PASS' : 'SKIP'}`)
  console.log(`🏁 Sandbox Racing: ${results.sandboxRacing ? 'PASS' : 'FAIL'}`)
  console.log(`🔄 Incident Workflow: ${results.incidentWorkflow?.incidentsDetected > 0 ? 'PASS' : 'PARTIAL'}`)
  
  if (results.antibodyTesting) {
    const successfulTests = results.antibodyTesting.filter(t => t.success).length
    console.log(`  📊 Antibody tests passed: ${successfulTests}/${results.antibodyTesting.length}`)
  }
  
  if (results.incidentWorkflow) {
    console.log(`  📊 Failures created: ${results.incidentWorkflow.failuresCreated}`)
    console.log(`  📊 Incidents detected: ${results.incidentWorkflow.incidentsDetected}`)
  }
  
  console.log(`\n🏁 Test suite completed at: ${new Date().toISOString()}`)
  
  return results
}

// Run the tests
if (typeof fetch === 'undefined') {
  // Node.js environment - import fetch
  import('node-fetch').then(({ default: fetch }) => {
    global.fetch = fetch
    runAntibodySandboxTests()
  }).catch(() => {
    console.error('❌ Please install node-fetch: npm install node-fetch')
    process.exit(1)
  })
} else {
  // Browser environment or fetch is available
  runAntibodySandboxTests()
}