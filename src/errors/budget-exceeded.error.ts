import { BaseError } from './base.error.js'

export class BudgetExceededError extends BaseError {
  constructor(
    message: string = 'Budget limit exceeded',
    metadata: Record<string, any> = {}
  ) {
    super(message, 403, 'BUDGET_EXCEEDED', metadata)
  }
}