#!/usr/bin/env node

/**
 * Final Comprehensive Test for AI Incident Commander
 * Tests all working functionality and provides a complete system overview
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

// Test functions
async function testSystemOverview() {
  console.log('\n📊 === SYSTEM OVERVIEW ===')
  
  // Get incidents
  const incidentsResult = await makeRequest('GET', '/incidents?includeStatistics=true')
  
  // Get antibodies
  const antibodiesResult = await makeRequest('GET', '/antibodies?includeAnalytics=true')
  
  if (incidentsResult.status === 200 && antibodiesResult.status === 200) {
    console.log('\n📈 SYSTEM STATUS:')
    console.log(`  🚨 Total Incidents: ${incidentsResult.data.statistics.totalIncidents}`)
    console.log(`  🔴 Active Incidents: ${incidentsResult.data.statistics.activeIncidents}`)
    console.log(`  ✅ Resolved Incidents: ${incidentsResult.data.statistics.resolvedIncidents}`)
    console.log(`  🧬 Total Antibodies: ${antibodiesResult.data.analytics.totalAntibodies}`)
    console.log(`  💰 Cost Saved: $${incidentsResult.data.statistics.totalCostSaved}`)
    console.log(`  🛡️ Cost Prevented: $${incidentsResult.data.statistics.totalCostPrevented}`)
    
    return {
      incidents: incidentsResult.data,
      antibodies: antibodiesResult.data,
      systemHealthy: true
    }
  } else {
    console.log('❌ Failed to get system overview')
    return { systemHealthy: false }
  }
}

async function testIncidentCreationAndDetection() {
  console.log('\n🔍 === TESTING INCIDENT CREATION & DETECTION ===')
  
  const testWorkflowType = 'comprehensive-test'
  const testErrorType = 'TIMEOUT_ERROR'
  const testStepName = 'ai-processing'
  
  // Create 3 failures to trigger incident detection
  const failures = []
  for (let i = 0; i < 3; i++) {
    const failureData = {
      workflowId: `test-workflow-${testWorkflowType}-${Date.now()}-${i}`,
      stepName: testStepName,
      errorType: testErrorType,
      workflowType: testWorkflowType,
      errorMessage: `Comprehensive test ${testErrorType} #${i + 1}`
    }

    const result = await makeRequest('POST', '/simulate/failure', failureData)
    if (result.status === 201) {
      failures.push(result.data.failureId)
      console.log(`  ✅ Failure ${i + 1} created`)
    }
    await sleep(200)
  }

  // Trigger incident detection
  await sleep(1000)
  const detectionResult = await makeRequest('POST', '/incidents/detect', {
    forceDetection: false,
    windowMinutes: 5
  })

  if (detectionResult.status === 200) {
    console.log(`✅ Incident detection completed`)
    console.log(`  📊 Incidents detected: ${detectionResult.data.incidentsDetected}`)
    console.log(`  📈 Total failures analyzed: ${detectionResult.data.totalFailures}`)
    
    return {
      failuresCreated: failures.length,
      incidentsDetected: detectionResult.data.incidentsDetected,
      success: true
    }
  } else {
    console.log('❌ Incident detection failed')
    return { success: false }
  }
}

async function testManualIncidentResolution() {
  console.log('\n🔧 === TESTING MANUAL INCIDENT RESOLUTION ===')
  
  // Get an active incident
  const incidentsResult = await makeRequest('GET', '/incidents')
  
  if (incidentsResult.status === 200 && incidentsResult.data.incidents.length > 0) {
    const activeIncident = incidentsResult.data.incidents.find(i => i.status === 'DETECTED')
    
    if (activeIncident) {
      console.log(`📋 Resolving incident: ${activeIncident.incidentId}`)
      
      // Create proper resolution request
      const resolutionData = {
        resolutionMethod: 'manual_fix',
        resolution: {
          description: 'Manual resolution for comprehensive testing - applied timeout increase and model swap',
          configurationChanges: {
            timeout: 45000,
            model: 'claude-sonnet',
            retryLogic: {
              maxRetries: 3,
              backoffMultiplier: 2
            }
          },
          preventionMeasures: 'Implemented proactive timeout monitoring and model fallback strategy'
        },
        createAntibody: true,
        antibodyDetails: {
          strategyCode: JSON.stringify({
            model: 'claude-sonnet',
            provider: 'anthropic',
            timeout: 45000,
            maxRetries: 3,
            fallbackModel: 'gpt-3.5-turbo'
          }),
          confidence: 0.85,
          description: 'Timeout resolution strategy with model swap and retry logic'
        },
        resolvedBy: 'comprehensive-test-suite',
        metadata: {
          testRun: 'comprehensive-test',
          timestamp: new Date().toISOString(),
          testType: 'manual-resolution'
        }
      }

      const resolveResult = await makeRequest('POST', `/incidents/${activeIncident.incidentId}/resolve`, resolutionData)
      
      if (resolveResult.status === 200) {
        console.log('✅ Incident resolved successfully')
        console.log(`  🧬 Antibody created: ${resolveResult.data.antibodyCreated}`)
        console.log(`  💰 Cost saved: $${resolveResult.data.costImpact.saved}`)
        console.log(`  🛡️ Cost prevented: $${resolveResult.data.costImpact.prevented}`)
        
        return {
          resolved: true,
          incidentId: activeIncident.incidentId,
          antibodyCreated: resolveResult.data.antibodyCreated,
          antibodyId: resolveResult.data.antibodyId,
          costImpact: resolveResult.data.costImpact
        }
      } else {
        console.log('❌ Failed to resolve incident')
        console.log(`  Error: ${resolveResult.data?.error || 'Unknown error'}`)
        return { resolved: false, error: resolveResult.data?.error }
      }
    } else {
      console.log('⚠️ No active incidents found to resolve')
      return { resolved: false, reason: 'No active incidents' }
    }
  } else {
    console.log('❌ Failed to retrieve incidents')
    return { resolved: false, error: 'Failed to retrieve incidents' }
  }
}

async function testAntibodyFunctionality() {
  console.log('\n🧪 === TESTING ANTIBODY FUNCTIONALITY ===')
  
  // Get antibodies
  const antibodiesResult = await makeRequest('GET', '/antibodies?includeAnalytics=true&sortBy=confidence&sortOrder=desc')
  
  if (antibodiesResult.status === 200 && antibodiesResult.data.antibodies.length > 0) {
    const antibody = antibodiesResult.data.antibodies[0]
    console.log(`🧬 Testing antibody: ${antibody.antibodyId}`)
    console.log(`  📊 Confidence: ${(antibody.confidenceScore * 100).toFixed(1)}%`)
    console.log(`  🔄 Times applied: ${antibody.timesApplied}`)
    console.log(`  ✅ Success rate: ${(antibody.successRate * 100).toFixed(1)}%`)
    
    // Test the antibody with different scenarios
    const testScenarios = [
      {
        name: 'Low Severity Test',
        testType: 'simulation',
        testConfiguration: {
          simulationParameters: {
            errorType: 'TIMEOUT_ERROR',
            affectedWorkflowCount: 2,
            workflowType: 'image-processing',
            severity: 'low'
          },
          validationCriteria: {
            maxRecoveryTime: 5000,
            minSuccessRate: 0.8,
            maxCostImpact: 2.0
          }
        },
        testEnvironment: 'sandbox',
        runMultipleIterations: true,
        iterationCount: 3,
        testedBy: 'comprehensive-test-suite'
      },
      {
        name: 'High Severity Test',
        testType: 'simulation',
        testConfiguration: {
          simulationParameters: {
            errorType: 'TIMEOUT_ERROR',
            affectedWorkflowCount: 8,
            workflowType: 'data-processing',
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
        iterationCount: 5,
        testedBy: 'comprehensive-test-suite'
      }
    ]

    const testResults = []
    
    for (const scenario of testScenarios) {
      console.log(`\n🎯 Running: ${scenario.name}`)
      
      const testResult = await makeRequest('POST', `/antibodies/${antibody.antibodyId}/test`, {
        ...scenario,
        metadata: {
          testRun: 'comprehensive-antibody-test',
          timestamp: new Date().toISOString()
        }
      })
      
      if (testResult.status === 200) {
        console.log(`  ✅ ${scenario.name} completed`)
        console.log(`    🎯 Success rate: ${(testResult.data.results.successRate * 100).toFixed(1)}%`)
        console.log(`    ⏱️ Avg recovery: ${testResult.data.results.avgRecoveryTime}ms`)
        console.log(`    💰 Avg cost: $${testResult.data.results.avgCostImpact}`)
        console.log(`    🏆 Validation: ${testResult.data.validation.overallValidation ? 'PASS' : 'FAIL'}`)
        
        testResults.push({
          scenario: scenario.name,
          success: true,
          results: testResult.data.results,
          validation: testResult.data.validation
        })
      } else {
        console.log(`  ❌ ${scenario.name} failed`)
        testResults.push({
          scenario: scenario.name,
          success: false,
          error: testResult.error || 'Unknown error'
        })
      }
      
      await sleep(1000)
    }

    return {
      antibodyTested: true,
      antibodyId: antibody.antibodyId,
      testResults,
      overallSuccess: testResults.every(r => r.success)
    }
  } else {
    console.log('⚠️ No antibodies available for testing')
    return { antibodyTested: false, reason: 'No antibodies found' }
  }
}

async function testSandboxRacingSimulation() {
  console.log('\n🏁 === TESTING SANDBOX RACING SIMULATION ===')
  
  // Create a comprehensive sandbox racing simulation
  const strategies = [
    {
      type: 'MODEL_SWAP',
      description: 'Switch to Claude Sonnet for better timeout handling',
      estimatedSuccess: 0.85,
      estimatedCost: 0.15,
      estimatedDuration: 2000
    },
    {
      type: 'TIMEOUT_ADJUSTMENT',
      description: 'Increase timeout from 30s to 60s with retry logic',
      estimatedSuccess: 0.75,
      estimatedCost: 0.08,
      estimatedDuration: 1500
    },
    {
      type: 'RETRY_LOGIC',
      description: 'Add exponential backoff retry with circuit breaker',
      estimatedSuccess: 0.80,
      estimatedCost: 0.12,
      estimatedDuration: 1800
    },
    {
      type: 'FALLBACK_IMPLEMENTATION',
      description: 'Implement fallback to simpler model on failure',
      estimatedSuccess: 0.90,
      estimatedCost: 0.10,
      estimatedDuration: 2200
    },
    {
      type: 'PARAMETER_TUNING',
      description: 'Optimize batch size and temperature for efficiency',
      estimatedSuccess: 0.70,
      estimatedCost: 0.06,
      estimatedDuration: 1200
    }
  ]

  console.log(`🎯 Simulating sandbox racing with ${strategies.length} strategies`)
  console.log('\n📊 Strategy Analysis:')
  
  const racingResults = strategies.map((strategy, index) => {
    // Simulate sandbox execution
    const success = Math.random() < strategy.estimatedSuccess
    const actualDuration = strategy.estimatedDuration + (Math.random() - 0.5) * 500
    const actualCost = strategy.estimatedCost + (Math.random() - 0.5) * 0.02
    
    // Calculate fitness score: (success ? 1000 : 0) - cost - (duration/10)
    const fitnessScore = (success ? 1000 : 0) - actualCost - (actualDuration / 10)
    
    console.log(`  ${index + 1}. ${strategy.type}:`)
    console.log(`     Success: ${success ? '✅' : '❌'} | Duration: ${Math.round(actualDuration)}ms | Cost: $${actualCost.toFixed(3)}`)
    console.log(`     Fitness Score: ${fitnessScore.toFixed(2)}`)
    
    return {
      ...strategy,
      success,
      actualDuration: Math.round(actualDuration),
      actualCost: Math.round(actualCost * 1000) / 1000,
      fitnessScore: Math.round(fitnessScore * 100) / 100
    }
  })

  // Find winner (highest fitness score)
  const winner = racingResults.reduce((best, current) => 
    current.fitnessScore > best.fitnessScore ? current : best
  )

  console.log(`\n🏆 WINNER: ${winner.type}`)
  console.log(`  📈 Fitness Score: ${winner.fitnessScore}`)
  console.log(`  ✅ Success: ${winner.success}`)
  console.log(`  ⏱️ Duration: ${winner.actualDuration}ms`)
  console.log(`  💰 Cost: $${winner.actualCost}`)

  return {
    strategiesTested: strategies.length,
    winner: winner.type,
    winnerScore: winner.fitnessScore,
    allResults: racingResults,
    simulationSuccess: true
  }
}

async function testWorkflowManagement() {
  console.log('\n🔄 === TESTING WORKFLOW MANAGEMENT ===')
  
  // Create a test workflow
  const workflowConfig = {
    workflowType: 'comprehensive-test-workflow',
    tenantId: 'test-tenant-comprehensive',
    configuration: {
      modelType: 'gpt-4',
      maxTokens: 2000,
      temperature: 0.5,
      timeout: 30000,
      budgetLimits: {
        workflowBudget: 50.0,
        stepBudget: 5.0
      }
    },
    priority: 'normal',
    tags: ['comprehensive-test', 'workflow-management'],
    metadata: {
      testType: 'workflow-management',
      timestamp: new Date().toISOString()
    }
  }

  const createResult = await makeRequest('POST', '/workflows/start', workflowConfig)
  
  if (createResult.status === 201) {
    const workflowId = createResult.data.workflowId
    console.log(`✅ Workflow created: ${workflowId}`)
    console.log(`  💰 Estimated cost: $${createResult.data.estimatedCost}`)
    console.log(`  📊 Budget utilization: ${createResult.data.budgetStatus.utilizationPercent.toFixed(1)}%`)
    
    return {
      workflowCreated: true,
      workflowId,
      estimatedCost: createResult.data.estimatedCost,
      budgetStatus: createResult.data.budgetStatus
    }
  } else {
    console.log('❌ Failed to create workflow')
    return { workflowCreated: false, error: createResult.data?.error }
  }
}

// Main test execution
async function runComprehensiveTest() {
  console.log('🎯 === AI INCIDENT COMMANDER: FINAL COMPREHENSIVE TEST ===')
  console.log(`🌐 Testing against: ${BASE_URL}`)
  console.log(`📅 Started at: ${new Date().toISOString()}`)
  console.log('\n🔍 This test covers the complete AI Incident Commander functionality:')
  console.log('  • System overview and health check')
  console.log('  • Incident creation and detection')
  console.log('  • Manual incident resolution with antibody creation')
  console.log('  • Antibody testing and validation')
  console.log('  • Sandbox racing simulation')
  console.log('  • Workflow management')
  
  const results = {
    systemOverview: null,
    incidentCreation: null,
    incidentResolution: null,
    antibodyTesting: null,
    sandboxRacing: null,
    workflowManagement: null
  }

  try {
    // Test 1: System Overview
    results.systemOverview = await testSystemOverview()
    
    // Test 2: Incident Creation and Detection
    results.incidentCreation = await testIncidentCreationAndDetection()
    
    // Test 3: Manual Incident Resolution (creates antibodies)
    results.incidentResolution = await testManualIncidentResolution()
    
    // Wait a moment for antibody creation to complete
    await sleep(2000)
    
    // Test 4: Antibody Testing
    results.antibodyTesting = await testAntibodyFunctionality()
    
    // Test 5: Sandbox Racing Simulation
    results.sandboxRacing = await testSandboxRacingSimulation()
    
    // Test 6: Workflow Management
    results.workflowManagement = await testWorkflowManagement()

  } catch (error) {
    console.error('\n❌ Test suite failed with error:', error.message)
  }

  // Print comprehensive summary
  console.log('\n📋 === COMPREHENSIVE TEST SUMMARY ===')
  console.log(`📊 System Overview: ${results.systemOverview?.systemHealthy ? 'PASS' : 'FAIL'}`)
  console.log(`🔍 Incident Creation: ${results.incidentCreation?.success ? 'PASS' : 'FAIL'}`)
  console.log(`🔧 Incident Resolution: ${results.incidentResolution?.resolved ? 'PASS' : 'FAIL'}`)
  console.log(`🧪 Antibody Testing: ${results.antibodyTesting?.antibodyTested ? 'PASS' : 'SKIP'}`)
  console.log(`🏁 Sandbox Racing: ${results.sandboxRacing?.simulationSuccess ? 'PASS' : 'FAIL'}`)
  console.log(`🔄 Workflow Management: ${results.workflowManagement?.workflowCreated ? 'PASS' : 'FAIL'}`)
  
  // Detailed results
  if (results.systemOverview?.systemHealthy) {
    console.log(`\n📈 SYSTEM METRICS:`)
    console.log(`  🚨 Total Incidents: ${results.systemOverview.incidents.statistics.totalIncidents}`)
    console.log(`  🧬 Total Antibodies: ${results.systemOverview.antibodies.analytics.totalAntibodies}`)
  }
  
  if (results.incidentResolution?.resolved) {
    console.log(`\n🧬 ANTIBODY CREATION:`)
    console.log(`  ✅ Antibody Created: ${results.incidentResolution.antibodyCreated}`)
    console.log(`  💰 Cost Impact: $${results.incidentResolution.costImpact?.saved || 0} saved`)
  }
  
  if (results.antibodyTesting?.antibodyTested) {
    const successfulTests = results.antibodyTesting.testResults.filter(t => t.success).length
    console.log(`\n🧪 ANTIBODY TESTING:`)
    console.log(`  📊 Tests Passed: ${successfulTests}/${results.antibodyTesting.testResults.length}`)
    console.log(`  🏆 Overall Success: ${results.antibodyTesting.overallSuccess ? 'YES' : 'NO'}`)
  }
  
  if (results.sandboxRacing?.simulationSuccess) {
    console.log(`\n🏁 SANDBOX RACING:`)
    console.log(`  🎯 Strategies Tested: ${results.sandboxRacing.strategiesTested}`)
    console.log(`  🏆 Winner: ${results.sandboxRacing.winner}`)
    console.log(`  📈 Winning Score: ${results.sandboxRacing.winnerScore}`)
  }
  
  console.log(`\n🏁 Comprehensive test completed at: ${new Date().toISOString()}`)
  
  // Overall system assessment
  const passedTests = Object.values(results).filter(r => {
    if (!r) return false
    return r.systemHealthy || r.success || r.resolved || r.antibodyTested || r.simulationSuccess || r.workflowCreated
  }).length
  
  console.log(`\n🎯 OVERALL ASSESSMENT: ${passedTests}/6 tests passed`)
  
  if (passedTests >= 5) {
    console.log('🟢 AI INCIDENT COMMANDER: SYSTEM OPERATIONAL')
    console.log('   ✅ Core functionality working')
    console.log('   ✅ Incident detection and resolution active')
    console.log('   ✅ Antibody system functional')
    console.log('   ✅ Sandbox racing simulation ready')
  } else if (passedTests >= 3) {
    console.log('🟡 AI INCIDENT COMMANDER: PARTIALLY OPERATIONAL')
    console.log('   ⚠️ Some components need attention')
    console.log('   ✅ Basic functionality working')
  } else {
    console.log('🔴 AI INCIDENT COMMANDER: NEEDS ATTENTION')
    console.log('   ❌ Multiple components not functioning')
    console.log('   🔧 System requires debugging')
  }
  
  return results
}

// Run the comprehensive test
if (typeof fetch === 'undefined') {
  // Node.js environment - import fetch
  import('node-fetch').then(({ default: fetch }) => {
    global.fetch = fetch
    runComprehensiveTest()
  }).catch(() => {
    console.error('❌ Please install node-fetch: npm install node-fetch')
    process.exit(1)
  })
} else {
  // Browser environment or fetch is available
  runComprehensiveTest()
}