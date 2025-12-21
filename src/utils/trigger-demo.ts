async function triggerDemo() {
    const url = 'http://localhost:3000/demo/start'
    console.log(`🚀 Triggering demo scenario at ${url}...`)

    try {
        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ scenario: 'timeout_surge' })
        })

        if (!response.ok) {
            const errorData = await response.json()
            throw new Error(`Status ${response.status}: ${JSON.stringify(errorData)}`)
        }

        const data = await response.json() as any
        console.log('✅ Demo scenario triggered successfully!')
        console.log('Incident ID:', data.incidentId)
        console.log('Signature:', data.signature)
        console.log('\nMonitor the Motia Workbench to see the healing process in action.')
    } catch (error: any) {
        console.error('❌ Failed to trigger demo scenario.')
        console.error('Error:', error.message)
    }
}

triggerDemo()
