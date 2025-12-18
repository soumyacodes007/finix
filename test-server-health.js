#!/usr/bin/env node

/**
 * Quick server health check to identify 500 errors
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
    if (response.status >= 400) {
      console.log('❌ Error Response:', JSON.stringify(data, null, 2))
    } else {
      console.log('✅ Success')
    }
    
    return { status: response.status, data }
  } catch (error) {
    console.error(`❌ Request failed:`, error.message)
    return { status: 500, error: error.message }
  }
}

async function testServerHealth() {
  console.log('🏥 === SERVER HEALTH CHECK ===')
  
  // Test basic endpoints
  const tests = [
    { method: 'GET', endpoint: '/test/antibodies', name: 'Test Antibodies' },
    { method: 'GET', endpoint: '/antibodies', name: 'Main Antibodies' },
    { method: 'GET', endpoint: '/incidents', name: 'Incidents' },
    { method: 'GET', endpoint: '/debug/state', name: 'Debug State' }
  ]

  const results = []
  
  for (const test of tests) {
    console.log(`\n📋 Testing: ${test.name}`)
    const result = await makeRequest(test.method, test.endpoint)
    results.push({
      name: test.name,
      endpoint: test.endpoint,
      status: result.status,
      success: result.status < 400
    })
  }

  console.log('\n📊 === HEALTH CHECK SUMMARY ===')
  results.forEach(result => {
    const status = result.success ? '✅ PASS' : '❌ FAIL'
    console.log(`${status} ${result.name} (${result.status})`)
  })

  const healthyEndpoints = results.filter(r => r.success).length
  console.log(`\n🎯 OVERALL HEALTH: ${healthyEndpoints}/${results.length} endpoints working`)
  
  return results
}

// Run the health check
if (typeof fetch === 'undefined') {
  import('node-fetch').then(({ default: fetch }) => {
    global.fetch = fetch
    testServerHealth()
  }).catch(() => {
    console.error('❌ Please install node-fetch: npm install node-fetch')
    process.exit(1)
  })
} else {
  testServerHealth()
}