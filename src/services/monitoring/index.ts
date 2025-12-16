import { 
  detectIncidents, 
  groupFailuresBySignature, 
  detectIncidentsFromGroups,
  filterRecentEvents,
  validateIncidentData
} from './incident-detector.js'

export const monitoringService = {
  detectIncidents,
  groupFailuresBySignature,
  detectIncidentsFromGroups,
  filterRecentEvents,
  validateIncidentData
}