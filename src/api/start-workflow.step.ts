import type { ApiRouteConfig } from 'motia'
import { z } from 'zod'

/**
 * API endpoint for launching AI workflows
 * Provides workflow creation and initialization capabilities
 * Requirements: 3.1, 3.4
 */
export const config: ApiRouteConfig = {
  name: 'StartWorkflow',
  type: 'api',
  method: 'POST',
  path: '/workflows/start',
  description: 'Launch a new AI workflow with specified configuration',
  flows: ['incident-management', 'budget-management'],
  emits: ['workflow-started'],
  bodySchema: z.object({
    workflowType: z.string().min(1).max(100),
    tenantId: z.string().min(1).max(50),
    configuration: z.object({
      modelType: z.enum(['gpt-4', 'gpt-3.5-turbo', 'claude-sonnet', 'claude-haiku']),
      maxTokens: z.number().min(1).max(32000).default(4000),
      temperature: z.number().min(0).max(2).default(0.7),
      timeout: z.number().min(1000).max(300000).default(30000),
      retryConfig: z.object({
        maxRetries: z.number().min(0).max(10).default(3),
        retryDelay: z.number().min(100).max(30000).default(1000),
        backoffMultiplier: z.number().min(1).max(5).default(2)
      }).optional(),
      budgetLimits: z.object({
        workflowBudget: z.number().min(0.01).max(10000),
        stepBudget: z.number().min(0.01).max(1000).optional(),
        hourlyBudget: z.number().min(0.01).max(1000).optional()
      })
    }),
    initialData: z.record(z.string(), z.any()).optional(),
    priority: z.enum(['low', 'normal', 'high', 'critical']).default('normal'),
    tags: z.array(z.string()).optional(),
    metadata: z.record(z.string(), z.string()).optional()
  }),
  responseSchema: {
    201: z.object({
      workflowId: z.string(),
      status: z.enum(['CREATED', 'STARTING', 'RUNNING']),
      createdAt: z.string(),
      configuration: z.any(),
      estimatedCost: z.number(),
      budgetStatus: z.object({
        allocated: z.number(),
        estimated: z.number(),
        remaining: z.number(),
        utilizationPercent: z.number()
      })
    }),
    400: z.object({ error: z.string(), details: z.string().optional() }),
    403: z.object({ error: z.string(), budgetExceeded: z.boolean() }),
    500: z.object({ error: z.string() })
  }
}

export const handler = async (req: any, { logger, state, emit }: any) => {
  const { workflowType, tenantId, configuration, initialData, priority, tags, metadata } = req.body

  logger.info('Workflow start requested', {
    workflowType,
    tenantId,
    modelType: configuration.modelType,
    priority
  })

  try {
    // Generate unique workflow ID
    const workflowId = `workflow-${workflowType}-${Date.now()}-${Math.random().toString(36).substring(2, 11)}`

    // Validate tenant exists and has permissions
    const tenant = await validateTenant(tenantId, state, logger)
    if (!tenant.valid) {
      return {
        status: 403,
        body: {
          error: 'Invalid tenant or insufficient permissions',
          details: tenant.reason
        }
      }
    }

    // Estimate workflow cost
    const costEstimation = await estimateWorkflowCost(configuration, initialData, logger)

    // Check budget limits
    const budgetCheck = await checkBudgetLimits(
      workflowId,
      workflowType,
      tenantId,
      configuration.budgetLimits,
      costEstimation.estimatedCost,
      state,
      logger
    )

    if (!budgetCheck.allowed) {
      return {
        status: 403,
        body: {
          error: 'Budget limit exceeded',
          budgetExceeded: true,
          details: budgetCheck.reason
        }
      }
    }

    // Create workflow record
    const workflow = {
      workflowId,
      workflowType,
      tenantId,
      status: 'CREATED',
      configuration,
      initialData: initialData || {},
      priority,
      tags: tags || [],
      metadata: metadata || {},
      createdAt: new Date().toISOString(),
      estimatedCost: costEstimation.estimatedCost,
      budgetAllocation: budgetCheck.allocation,
      createdBy: 'api',
      version: '1.0.0'
    }

    // Store workflow in state management
    await state.set('workflows', workflowId, workflow)
    await state.set('workflow-status', workflowId, {
      workflowId,
      status: 'CREATED',
      lastUpdated: new Date().toISOString()
    })

    // Store budget tracking
    await state.set('budgets', workflowId, {
      workflowId,
      workflowType,
      tenantId,
      allocatedBudget: configuration.budgetLimits.workflowBudget,
      spentBudget: 0,
      preventedCost: 0,
      estimatedCost: costEstimation.estimatedCost,
      lastUpdated: new Date().toISOString()
    })

    // Initialize workflow execution (this would integrate with actual workflow engine)
    const initializationResult = await initializeWorkflowExecution(workflow, logger)

    if (!initializationResult.success) {
      // Clean up on failure
      await state.delete('workflows', workflowId)
      await state.delete('workflow-status', workflowId)
      await state.delete('budgets', workflowId)

      return {
        status: 500,
        body: {
          error: 'Failed to initialize workflow execution',
          details: initializationResult.error
        }
      }
    }

    // Update status to STARTING
    workflow.status = 'STARTING'
    await state.set('workflows', workflowId, workflow)
    await state.set('workflow-status', workflowId, {
      workflowId,
      status: 'STARTING',
      lastUpdated: new Date().toISOString()
    })

    logger.info('Workflow created successfully', {
      workflowId,
      workflowType,
      tenantId,
      estimatedCost: costEstimation.estimatedCost,
      budgetAllocated: configuration.budgetLimits.workflowBudget
    })

    return {
      status: 201,
      body: {
        workflowId,
        status: workflow.status,
        createdAt: workflow.createdAt,
        configuration: workflow.configuration,
        estimatedCost: costEstimation.estimatedCost,
        budgetStatus: {
          allocated: configuration.budgetLimits.workflowBudget,
          estimated: costEstimation.estimatedCost,
          remaining: configuration.budgetLimits.workflowBudget - costEstimation.estimatedCost,
          utilizationPercent: (costEstimation.estimatedCost / configuration.budgetLimits.workflowBudget) * 100
        }
      }
    }

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    
    logger.error('Failed to start workflow', {
      workflowType,
      tenantId,
      error: errorMessage,
      stack: error instanceof Error ? error.stack : undefined
    })

    return {
      status: 500,
      body: {
        error: 'Failed to start workflow',
        details: errorMessage
      }
    }
  }
}

/**
 * Validate tenant permissions and status
 */
async function validateTenant(
  tenantId: string,
  state: any,
  logger: any
): Promise<{ valid: boolean; reason?: string }> {
  try {
    // In a real implementation, this would check tenant permissions, status, etc.
    // For now, we'll do basic validation
    
    if (!tenantId || tenantId.length < 1) {
      return { valid: false, reason: 'Invalid tenant ID' }
    }

    // Check if tenant exists in our records
    const tenant = await state.get('tenants', tenantId)
    if (!tenant) {
      // For demo purposes, create a basic tenant record
      const newTenant = {
        tenantId,
        status: 'active',
        createdAt: new Date().toISOString(),
        permissions: ['workflow:create', 'workflow:manage']
      }
      await state.set('tenants', tenantId, newTenant)
    }

    return { valid: true }

  } catch (error) {
    logger.error('Tenant validation failed', {
      tenantId,
      error: error instanceof Error ? error.message : 'Unknown error'
    })
    return { valid: false, reason: 'Tenant validation error' }
  }
}

/**
 * Estimate workflow execution cost
 */
async function estimateWorkflowCost(
  configuration: any,
  initialData: any,
  logger: any
): Promise<{ estimatedCost: number; breakdown: any }> {
  try {
    // Base cost estimation based on model type and configuration
    const modelCosts = {
      'gpt-4': 0.03, // per 1K tokens
      'gpt-3.5-turbo': 0.002,
      'claude-sonnet': 0.015,
      'claude-haiku': 0.0008
    }

    const baseCostPerToken = modelCosts[configuration.modelType as keyof typeof modelCosts] || 0.01
    const estimatedTokens = configuration.maxTokens || 4000
    const estimatedSteps = Math.ceil((initialData?.complexity || 1) * 5) // Estimate steps based on complexity
    
    const tokenCost = (estimatedTokens * baseCostPerToken) / 1000
    const stepCost = tokenCost * estimatedSteps
    const timeoutBuffer = (configuration.timeout / 30000) * 0.01 // Small cost for longer timeouts
    
    const estimatedCost = stepCost + timeoutBuffer

    const breakdown = {
      modelType: configuration.modelType,
      estimatedTokens,
      estimatedSteps,
      tokenCostPer1K: baseCostPerToken,
      stepCost,
      timeoutBuffer,
      totalCost: estimatedCost
    }

    logger.info('Workflow cost estimated', {
      modelType: configuration.modelType,
      estimatedCost,
      breakdown
    })

    return { estimatedCost, breakdown }

  } catch (error) {
    logger.error('Cost estimation failed', {
      error: error instanceof Error ? error.message : 'Unknown error'
    })
    // Return conservative estimate on error
    return { estimatedCost: 1.0, breakdown: { error: 'Estimation failed' } }
  }
}

/**
 * Check budget limits at all levels
 */
async function checkBudgetLimits(
  workflowId: string,
  workflowType: string,
  tenantId: string,
  budgetLimits: any,
  estimatedCost: number,
  state: any,
  logger: any
): Promise<{ allowed: boolean; reason?: string; allocation?: any }> {
  try {
    // Check workflow-level budget
    if (estimatedCost > budgetLimits.workflowBudget) {
      return {
        allowed: false,
        reason: `Estimated cost ${estimatedCost} exceeds workflow budget ${budgetLimits.workflowBudget}`
      }
    }

    // Check workflow-type level budget (aggregate across all workflows of this type)
    const workflowTypeSpending = await calculateWorkflowTypeSpending(workflowType, tenantId, state)
    const workflowTypeBudget = budgetLimits.workflowBudget * 10 // Example: 10x individual workflow budget
    
    if (workflowTypeSpending.total + estimatedCost > workflowTypeBudget) {
      return {
        allowed: false,
        reason: `Workflow type ${workflowType} would exceed budget limit`
      }
    }

    // Check tenant-level budget
    const tenantSpending = await calculateTenantSpending(tenantId, state)
    const tenantBudget = budgetLimits.workflowBudget * 100 // Example: 100x individual workflow budget
    
    if (tenantSpending.total + estimatedCost > tenantBudget) {
      return {
        allowed: false,
        reason: `Tenant ${tenantId} would exceed budget limit`
      }
    }

    const allocation = {
      workflowBudget: budgetLimits.workflowBudget,
      workflowTypeRemaining: workflowTypeBudget - workflowTypeSpending.total,
      tenantRemaining: tenantBudget - tenantSpending.total,
      estimatedCost
    }

    return { allowed: true, allocation }

  } catch (error) {
    logger.error('Budget check failed', {
      workflowId,
      error: error instanceof Error ? error.message : 'Unknown error'
    })
    return { allowed: false, reason: 'Budget validation error' }
  }
}

/**
 * Calculate current spending for a workflow type
 */
async function calculateWorkflowTypeSpending(
  workflowType: string,
  tenantId: string,
  state: any
): Promise<{ total: number; count: number }> {
  try {
    const budgets = await state.getGroup('budgets') || {}
    let total = 0
    let count = 0

    for (const budget of Object.values(budgets) as any[]) {
      if (budget.workflowType === workflowType && budget.tenantId === tenantId) {
        total += budget.spentBudget || 0
        count++
      }
    }

    return { total, count }
  } catch {
    return { total: 0, count: 0 }
  }
}

/**
 * Calculate current spending for a tenant
 */
async function calculateTenantSpending(tenantId: string, state: any): Promise<{ total: number; count: number }> {
  try {
    const budgets = await state.getGroup('budgets') || {}
    let total = 0
    let count = 0

    for (const budget of Object.values(budgets) as any[]) {
      if (budget.tenantId === tenantId) {
        total += budget.spentBudget || 0
        count++
      }
    }

    return { total, count }
  } catch {
    return { total: 0, count: 0 }
  }
}

/**
 * Initialize workflow execution in the workflow engine
 */
async function initializeWorkflowExecution(
  workflow: any,
  logger: any
): Promise<{ success: boolean; error?: string }> {
  try {
    // In a real implementation, this would:
    // 1. Submit workflow to execution engine
    // 2. Set up monitoring and event handlers
    // 3. Initialize first step
    // 4. Set up budget monitoring
    
    logger.info('Initializing workflow execution', {
      workflowId: workflow.workflowId,
      workflowType: workflow.workflowType
    })

    // Simulate initialization delay
    await new Promise(resolve => setTimeout(resolve, 100))

    // For demo purposes, assume initialization succeeds
    return { success: true }

  } catch (error) {
    logger.error('Workflow initialization failed', {
      workflowId: workflow.workflowId,
      error: error instanceof Error ? error.message : 'Unknown error'
    })
    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' }
  }
}