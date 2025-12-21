import type { ApiRouteConfig } from 'motia'
import { z } from 'zod'

export const config: ApiRouteConfig = {
    name: 'DemoScenario',
    type: 'api',
    method: 'POST',
    path: '/demo/start',
    description: 'Triggers a full end-to-end demo scenario: failures -> detection -> pause -> strategy -> race -> heal',
    emits: ['incident-detected'],
    flows: ['incident-management'],
    bodySchema: z.object({
        scenario: z.enum(['timeout_surge', 'rate_limit_blocking', 'budget_warning']).default('timeout_surge')
    }),
    responseSchema: {
        200: z.object({
            success: z.boolean(),
            message: z.string(),
            incidentId: z.string(),
            signature: z.string()
        })
    }
}

export const handler = async (req: any, { emit, logger, state }: any) => {
    const scenario = req.body?.scenario || 'timeout_surge'
    logger.info(`Starting demo scenario: ${scenario}`)

    // 1. Pre-populate "Affected Step" code in state so StrategyGenerator has context
    const mockCode = `
export const handler = async ({ data, logger }) => {
  logger.info('Processing AI task...')
  // Potential failure point:
  const result = await someLLMProvider.process(data.text, { timeout: 5000 })
  return result
}`
    await state.set('step-definitions', 'step-code-ai-processing', {
        code: mockCode,
        workflowType: 'ai-processing'
    })

    // 2. Create simulated failures
    const signature = 'demo-signature-123'
    const incidentId = `incident-demo-${Date.now()}`

    const errorType = scenario === 'timeout_surge' ? 'TIMEOUT_ERROR' :
        scenario === 'rate_limit_blocking' ? 'RATE_LIMIT_ERROR' : 'BUDGET_EXCEEDED'

    const incident = {
        incidentId,
        signature,
        status: 'DETECTED',
        errorType,
        errorDetails: `Surge in ${scenario} detected across 3 workflows`,
        affectedWorkflowType: 'ai-processing',
        affectedWorkflowIds: ['wf-1', 'wf-2', 'wf-3'],
        detectedAt: new Date().toISOString(),
        severity: 'high'
    }

    await state.set('incidents', signature, incident)

    // 3. Emit incident-detected to trigger the pause/strategy loop
    await emit({
        topic: 'incident-detected',
        data: {
            incidentId,
            signature,
            affectedWorkflowIds: incident.affectedWorkflowIds,
            errorType: incident.errorType,
            errorDetails: incident.errorDetails
        }
    })

    logger.info('Demo scenario triggered', { incidentId, signature })

    return {
        status: 200,
        body: {
            success: true,
            message: 'Demo scenario triggered. Monitor the workbench to see the healing loop.',
            incidentId,
            signature
        }
    }
}
