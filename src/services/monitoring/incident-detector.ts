import type { StepFailedEvent, SystemEvent } from '../../types/events.js'
import type { Incident } from '../../types/incident.js'
import { generateIncidentSignature } from '../../utils/incident-signature.js'

/**
 * Incident detection service that groups failures and identifies patterns
 * Implements Requirements 2.1, 2.2, 2.5
 */

export interface FailureGroup {
  signature: string
  stepName: string
  errorType: string
  workflowType: string
  failures: StepFailedEvent[]
  count: number
  firstSeen: string
  lastSeen: string
}

export interface IncidentDetectionResult {
  incidents: Incident[]
  totalFailures: number
  groupsAnalyzed: number
}

/**
 * Groups failures by incident signature to detect patterns
 */
export function groupFailuresBySignature(
  stepFailedEvents: StepFailedEvent[],
  budgetExceededEvents: any[] = []
): Map<string, FailureGroup> {
  const groups = new Map<string, FailureGroup>()

  // Process STEP_FAILED events
  for (const event of stepFailedEvents) {
    const signature = generateIncidentSignature(
      event.stepName,
      event.errorType,
      event.workflowType
    )

    if (!groups.has(signature)) {
      groups.set(signature, {
        signature,
        stepName: event.stepName,
        errorType: event.errorType,
        workflowType: event.workflowType,
        failures: [],
        count: 0,
        firstSeen: event.timestamp,
        lastSeen: event.timestamp
      })
    }

    const group = groups.get(signature)!
    group.failures.push(event)
    group.count++
    group.lastSeen = event.timestamp
  }

  // Process BUDGET_EXCEEDED events (convert to failure-like format)
  for (const event of budgetExceededEvents) {
    const signature = generateIncidentSignature(
      'budget-validation',
      'BUDGET_EXCEEDED',
      'unknown' // We might not have workflow type in budget events
    )

    if (!groups.has(signature)) {
      groups.set(signature, {
        signature,
        stepName: 'budget-validation',
        errorType: 'BUDGET_EXCEEDED',
        workflowType: 'unknown',
        failures: [],
        count: 0,
        firstSeen: new Date().toISOString(),
        lastSeen: new Date().toISOString()
      })
    }

    const group = groups.get(signature)!
    // Convert budget event to failure-like format
    const syntheticFailure: StepFailedEvent = {
      workflowId: event.workflowId,
      stepName: 'budget-validation',
      errorType: 'BUDGET_EXCEEDED',
      errorMessage: `Budget exceeded: ${event.budgetType} level`,
      timestamp: new Date().toISOString(),
      workflowType: 'unknown'
    }
    
    group.failures.push(syntheticFailure)
    group.count++
    group.lastSeen = syntheticFailure.timestamp
  }

  return groups
}

/**
 * Detects incidents from failure groups based on threshold (3+ failures)
 */
export function detectIncidentsFromGroups(
  failureGroups: Map<string, FailureGroup>,
  threshold: number = 3
): Incident[] {
  const incidents: Incident[] = []

  for (const [signature, group] of failureGroups) {
    // Requirement 2.1: Detect incident when 3+ failures occur
    if (group.count >= threshold) {
      const incident: Incident = {
        incidentId: `incident-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        signature,
        errorType: group.errorType as any,
        affectedWorkflowType: group.workflowType,
        affectedWorkflowIds: group.failures.map(f => f.workflowId),
        status: 'DETECTED',
        detectedAt: new Date().toISOString(),
        costSaved: 0, // Will be calculated during resolution
        costPrevented: 0, // Will be calculated during resolution
        strategiesTested: 0 // Will be updated during strategy racing
      }

      incidents.push(incident)
    }
  }

  return incidents
}

/**
 * Main incident detection function that processes events and returns incidents
 */
export function detectIncidents(
  stepFailedEvents: StepFailedEvent[],
  budgetExceededEvents: any[] = [],
  threshold: number = 3
): IncidentDetectionResult {
  // Group failures by signature (Requirement 2.5: avoid duplicate incidents)
  const failureGroups = groupFailuresBySignature(stepFailedEvents, budgetExceededEvents)
  
  // Detect incidents from groups
  const incidents = detectIncidentsFromGroups(failureGroups, threshold)
  
  return {
    incidents,
    totalFailures: stepFailedEvents.length + budgetExceededEvents.length,
    groupsAnalyzed: failureGroups.size
  }
}

/**
 * Filters events to only include recent ones within monitoring window
 */
export function filterRecentEvents<T extends { timestamp: string }>(
  events: T[],
  windowMinutes: number = 5
): T[] {
  const cutoffTime = new Date(Date.now() - windowMinutes * 60 * 1000)
  
  return events.filter(event => {
    const eventTime = new Date(event.timestamp)
    return eventTime >= cutoffTime
  })
}

/**
 * Validates incident signature format and properties
 */
export function validateIncidentData(incident: Incident): boolean {
  return !!(
    incident.incidentId &&
    incident.signature &&
    incident.signature.length === 64 && // SHA256 hash length
    incident.errorType &&
    incident.affectedWorkflowIds.length > 0 &&
    incident.detectedAt
  )
}