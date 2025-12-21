import Groq from 'groq-sdk'
import type { RepairStrategy, StrategyType } from '../../types/repair-strategy.js'

/**
 * Groq LLM service for generating repair strategies
 * Uses Groq's fast inference API for strategy generation
 */

export class GroqService {
  private client: Groq
  private model: string

  constructor(apiKey?: string, model: string = 'openai/gpt-oss-120b') {
    const key = apiKey || process.env.GROQ_API_KEY
    if (!key) {
      console.warn('⚠️ GROQ_API_KEY is missing. Strategy generation will fail. Please set it in your environment or a .env file.')
    }
    this.client = new Groq({
      apiKey: key || 'missing_key'
    })
    this.model = model
  }

  /**
   * Generates 5 diverse repair strategies for an incident using Groq LLM
   */
  async generateRepairStrategies(
    incidentId: string,
    errorType: string,
    errorDetails: string,
    affectedStepCode?: string
  ): Promise<RepairStrategy[]> {
    const prompt = this.buildStrategyGenerationPrompt(errorType, errorDetails, affectedStepCode)

    try {
      const completion = await this.client.chat.completions.create({
        messages: [
          {
            role: 'system',
            content: 'You are an expert SRE and AI workflow repair specialist. Your task is to generate 5 distinct, high-quality repair strategies for a failing AI step. You must provide exactly one strategy for each of the 5 requested categories. Each strategy must include specific configuration values (like timeouts in ms, model names, etc.) that can be applied directly. Return ONLY a JSON object.'
          },
          {
            role: 'user',
            content: prompt
          }
        ],
        model: this.model,
        temperature: 0.7,
        max_tokens: 2000,
        response_format: { type: 'json_object' }
      })

      const response = completion.choices[0]?.message?.content
      if (!response) {
        throw new Error('No response from Groq API')
      }

      const parsedResponse = JSON.parse(response)
      return this.parseStrategiesFromResponse(parsedResponse, incidentId)

    } catch (error) {
      throw new Error(`Groq API error: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }
  }

  /**
   * Builds the prompt for strategy generation
   */
  private buildStrategyGenerationPrompt(
    errorType: string,
    errorDetails: string,
    affectedStepCode?: string
  ): string {
    return `
Generate exactly 5 diverse repair strategies for this AI workflow incident:

**Error Type:** ${errorType}
**Error Details:** ${errorDetails}
${affectedStepCode ? `**Affected Step Code:** ${affectedStepCode}` : ''}

**Required Strategy Types (generate exactly one of each):**
1. MODEL_SWAP - Switch to a different LLM provider or model
2. TIMEOUT_ADJUSTMENT - Modify timeout values or retry intervals  
3. RETRY_LOGIC - Add or modify exponential backoff and retry mechanisms
4. FALLBACK_IMPLEMENTATION - Implement alternative approaches or graceful degradation
5. PARAMETER_TUNING - Adjust batch sizes, rate limits, or other parameters

**Requirements:**
- Each strategy must be executable as a code patch
- Include specific implementation details
- Provide confidence scores (0.0-1.0)
- Estimate cost impact and duration
- Address the root cause of the error

**Response Format (JSON):**
{
  "strategies": [
    {
      "type": "MODEL_SWAP",
      "description": "Detailed description of the strategy",
      "patchCode": "Executable code or configuration changes",
      "confidence": 0.85,
      "estimatedCost": 10.50,
      "estimatedDuration": 300,
      "reasoning": "Why this strategy will work"
    },
    // ... 4 more strategies
  ]
}
`
  }

  /**
   * Parses the LLM response into RepairStrategy objects
   */
  private parseStrategiesFromResponse(response: any, incidentId: string): RepairStrategy[] {
    if (!response.strategies || !Array.isArray(response.strategies)) {
      throw new Error('Invalid response format: missing strategies array')
    }

    if (response.strategies.length !== 5) {
      throw new Error(`Expected exactly 5 strategies, got ${response.strategies.length}`)
    }

    const requiredTypes: StrategyType[] = [
      'MODEL_SWAP',
      'TIMEOUT_ADJUSTMENT',
      'RETRY_LOGIC',
      'FALLBACK_IMPLEMENTATION',
      'PARAMETER_TUNING'
    ]

    const strategies: RepairStrategy[] = []
    const usedTypes = new Set<StrategyType>()

    for (let i = 0; i < response.strategies.length; i++) {
      const strategy = response.strategies[i]

      // Validate required fields
      if (!strategy.type || !strategy.description || !strategy.patchCode) {
        throw new Error(`Strategy ${i + 1} missing required fields`)
      }

      // Ensure we have one of each required type
      const strategyType = strategy.type as StrategyType
      if (!requiredTypes.includes(strategyType)) {
        throw new Error(`Invalid strategy type: ${strategyType}`)
      }

      if (usedTypes.has(strategyType)) {
        throw new Error(`Duplicate strategy type: ${strategyType}`)
      }
      usedTypes.add(strategyType)

      strategies.push({
        strategyId: `strategy-${incidentId}-${Date.now()}-${i + 1}`,
        incidentId,
        type: strategyType,
        description: strategy.description,
        patchCode: strategy.patchCode,
        generationMethod: 'llm',
        confidence: strategy.confidence || 0.5,
        estimatedCost: strategy.estimatedCost || 0,
        estimatedDuration: strategy.estimatedDuration || 0,
        createdAt: new Date().toISOString()
      })
    }

    // Ensure we have all required types
    for (const requiredType of requiredTypes) {
      if (!usedTypes.has(requiredType)) {
        throw new Error(`Missing required strategy type: ${requiredType}`)
      }
    }

    return strategies
  }

  /**
   * Validates that a strategy is executable
   */
  validateStrategy(strategy: RepairStrategy): boolean {
    try {
      // Basic validation
      if (!strategy.patchCode || strategy.patchCode.trim().length === 0) {
        return false
      }

      // Try to parse as JSON if it looks like JSON
      if (strategy.patchCode.trim().startsWith('{')) {
        JSON.parse(strategy.patchCode)
      }

      // Additional validation based on strategy type
      switch (strategy.type) {
        case 'MODEL_SWAP':
          return strategy.patchCode.includes('model') || strategy.patchCode.includes('provider')
        case 'TIMEOUT_ADJUSTMENT':
          return strategy.patchCode.includes('timeout') || strategy.patchCode.includes('duration')
        case 'RETRY_LOGIC':
          return strategy.patchCode.includes('retry') || strategy.patchCode.includes('backoff')
        case 'FALLBACK_IMPLEMENTATION':
          return strategy.patchCode.includes('fallback') || strategy.patchCode.includes('alternative')
        case 'PARAMETER_TUNING':
          return strategy.patchCode.includes('batch') || strategy.patchCode.includes('rate') || strategy.patchCode.includes('limit')
        default:
          return true
      }
    } catch (error) {
      return false
    }
  }
}