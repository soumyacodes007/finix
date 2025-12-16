import { createHash } from 'crypto'

/**
 * Generates a consistent incident signature based on error characteristics
 * This ensures the same types of failures are grouped together
 */
export function generateIncidentSignature(
  stepName: string,
  errorType: string,
  workflowType: string
): string {
  // Normalize inputs to ensure consistency
  const normalizedStepName = stepName.toLowerCase().trim()
  const normalizedErrorType = errorType.toLowerCase().trim()
  const normalizedWorkflowType = workflowType.toLowerCase().trim()
  
  // Create a deterministic string for hashing
  const signatureInput = `${normalizedStepName}:${normalizedErrorType}:${normalizedWorkflowType}`
  
  // Generate SHA256 hash
  return createHash('sha256').update(signatureInput).digest('hex')
}

/**
 * Validates that an incident signature matches the expected format
 */
export function isValidIncidentSignature(signature: string): boolean {
  // SHA256 hash should be 64 characters of hexadecimal
  return /^[a-f0-9]{64}$/.test(signature)
}

/**
 * Extracts components from the original signature input for debugging
 * Note: This is for testing/debugging only - signatures are one-way hashes
 */
export function createSignatureComponents(
  stepName: string,
  errorType: string,
  workflowType: string
) {
  return {
    stepName: stepName.toLowerCase().trim(),
    errorType: errorType.toLowerCase().trim(),
    workflowType: workflowType.toLowerCase().trim(),
    signature: generateIncidentSignature(stepName, errorType, workflowType)
  }
}