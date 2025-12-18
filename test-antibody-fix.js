#!/usr/bin/env node

/**
 * Test to verify the antibody retrieval fix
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
    
    return { status: response.status, data }
  } catch (error) {
    console.error(`❌ Request failed:`, error.message)
    return { status: 500, error: error.message }
  }
}

async function testAntibodyFix() {
  console.log('🔧 === TESTING ANTIBODY RETRIEVAL FIX ===')
  
  // Step 1: Check debug endpoint
  console.log('\n1️⃣ Checking debug endpoint for antibodies...')
  const debugResult = await makeRequest('GET', '/debug/state/antibodies')
  
  if (debugResult.status === 200) {
    console.log(`📊 Debug result:`)
    console.log(`   Group type: ${Array.isArray(debugResult.data.data) ? 'array' : 'object'}`)
    console.log(`   Count: ${debugResult.data.count}`)
    console.log(`   Keys: ${debugResult.data.keys.join(', ')}`)
    
    if (debugResult.data.count > 0) {
      console.log(`   First antibody ID: ${debugResult.data.data[0]?.antibodyId}`)
      console.log(`   First antibody confidence: ${debugResult.data.data[0]?.confidenceScore}`)
    }
  }
  
  // Step 2: Check regular antibodies endpoint
  console.log('\n2️⃣ Checking regular antibodies endpoint...')
  const antibodiesResult = await makeRequest('GET', '/antibodies?includeAnalytics=true')
  
  if (antibodiesResult.status === 200) {
    console.log(`📊 Antibodies result:`)
    console.log(`   Count: ${antibodiesResult.data.antibodies.length}`)
    console.log(`   Analytics total: ${antibodiesResult.data.analytics.totalAntibodies}`)
    
    if (antibodiesResult.data.antibodies.length > 0) {
      console.log(`   First antibody ID: ${antibodiesResult.data.antibodies[0]?.antibodyId}`)
      console.log('✅ SUCCESS: Antibodies are now being retrieved!')
      
      // Test antibody functionality
      const antibodyId = antibodiesResult.data.antibodies[0].antibodyId
      console.log(`\n3️⃣ Testing antibody functionality: ${antibodyId}`)
      
      const testData = {
        testType: 'simulation',
        testConfiguration: {
          simulationParameters: {
            errorType: 'TIMEOUT_ERROR',
            affectedWorkflowCount: 2,
            workflowType: 'fix-test',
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
        testedBy: 'antibody-fix-test'
      }
      
      const testResult = await makeRequest('POST', `/antibodies/${antibodyId}/test`, testData)
      
      if (testResult.status === 200) {
        console.log('✅ SUCCESS: Antibody testing works!')
        console.log(`🎯 Success rate: ${(testResult.data.results.successRate * 100).toFixed(1)}%`)
        console.log(`⏱️ Avg recovery time: ${testResult.data.results.avgRecoveryTime}ms`)
        console.log(`💰 Avg cost impact: $${testResult.data.results.avgCostImpact}`)
        console.log(`🏆 Overall validation: ${testResult.data.validation.overallValidation ? 'PASS' : 'FAIL'}`)
        
        return {
          antibodyRetrievalFixed: true,
          antibodyTestingWorks: true,
          antibodyCount: antibodiesResult.data.antibodies.length
        }
      } else {
        console.log('❌ Antibody testing failed')
        return {
          antibodyRetrievalFixed: true,
          antibodyTestingWorks: false,
          antibodyCount: antibodiesResult.data.antibodies.length
        }
      }
    } else {
      console.log('❌ Still no antibodies found in regular endpoint')
      return {
        antibodyRetrievalFixed: false,
        debugEndpointWorking: debugResult.data.count > 0,
        debugCount: debugResult.data.count
      }
    }
  } else {
    console.log('❌ Failed to get antibodies from regular endpoint')
    return {
      antibodyRetrievalFixed: false,
      endpointError: true
    }
  }
}

// Run the test
if (typeof fetch === 'undefined') {
  import('node-fetch').then(({ default: fetch }) => {
    global.fetch = fetch
    testAntibodyFix().then(result => {
      console.log('\n📋 ANTIBODY FIX TEST RESULT:', result)
      
      if (result.antibodyRetrievalFixed && result.antibodyTestingWorks) {
        console.log('\n🎉 SUCCESS: Both antibody retrieval and testing are now working!')
      } else if (result.antibodyRetrievalFixed) {
        console.log('\n🟡 PARTIAL SUCCESS: Antibody retrieval works, but testing needs work')
      } else {
        console.log('\n🔴 ISSUE: Antibody retrieval still not working')
        if (result.debugEndpointWorking) {
          console.log('   Debug endpoint shows antibodies exist, but regular endpoint can\'t access them')
        }
      }
    })
  }).catch(() => {
    console.error('❌ Please install node-fetch: npm install node-fetch')
    process.exit(1)
  })
} else {
  testAntibodyFix().then(result => {
    console.log('\n📋 ANTIBODY FIX TEST RESULT:', result)
  })
}