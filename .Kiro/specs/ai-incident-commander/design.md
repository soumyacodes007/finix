# AI Incident Commander Design Document

## Overview

The AI Incident Commander is a Motia-native control plane that provides autonomous incident detection, repair strategy generation, and immune system learning for long-running AI workflows. The system operates as a distributed event-driven architecture using Motia's primitives (API steps, event steps, cron steps, state management, and real-time streams) to create a self-healing ecosystem that prevents cost bleed and learns from each incident.

The system implements a biological immune system metaphor where incidents are detected like pathogens, repair strategies are generated and tested like antibodies, and successful strategies are stored in memory for instant future healing. This approach transforms traditional reactive incident management into a proactive, learning system that becomes stronger with each failure.

## Architecture

### Why Only Possible on Motia

This AI Incident Commander system leverages Motia's unique primitives in ways that would be impossible or extremely difficult on other platforms:

**1. Atomic Workflow Snapshots + Resume**
- Motia's built-in state snapshots enable instant workflow pausing without data loss
- Resume from exact checkpoint after applying repairs
- No other platform provides this level of workflow state management

**2. Event-Driven Immune System**
- Motia's event bus enables the biological immune system metaphor
- Events naturally model pathogen detection → antibody response → memory formation
- Seamless event propagation across distributed step components

**3. Parallel Strategy Racing**
- Motia's isolated step execution enables safe sandbox testing
- Multiple repair strategies can be tested concurrently without interference
- Built-in state isolation prevents sandbox contamination

**4. Real-Time Learning Visualization**
- Motia's streams provide live strategy racing visualization
- Users can watch the immune system learn and adapt in real-time
- No polling required - true real-time updates via SSE/WebSocket

**5. Polyglot LLM Integration**
- Motia's polyglot steps enable seamless LLM integration for strategy generation
- TypeScript for orchestration, Python for ML/AI components
- Built-in adapter patterns for external AI services

**6. Time-Travel Debugging**
- Motia's observability enables replay of incident resolution
- Debug why certain strategies were chosen over others
- Fork alternative resolution paths for testing

### System Components Overview

The AI Incident Commander consists of seven interconnected layers, each implemented as Motia steps:

1. **Budget Guard Layer** - Preventive cost control (API + Event steps)
2. **Detection Layer** - Pattern recognition across workflows (Cron step)
3. **Pause Layer** - Bulk workflow state preservation (Event step)
4. **Repair Generation Layer** - LLM-powered strategy creation (Event step)
5. **Immune System Racing Layer** - Parallel strategy testing (Event step)
6. **Deployment Layer** - Winning strategy application (Event step)
7. **Resume Layer** - Bulk workflow restoration (Event step)
8. **Antibody Memory Layer** - Learning and instant healing (State management)

### Event Flow Architecture

```mermaid
graph TD
    A[Workflow Execution] --> B{Budget Check}
    B -->|Within Budget| C[Execute Step]
    B -->|Exceeds Budget| D[BUDGET_EXCEEDED Event]
    C --> E{Step Success?}
    E -->|Success| F[Continue Workflow]
    E -->|Failure| G[STEP_FAILED Event]
    
    H[Monitor Cron] --> I{Pattern Detection}
    I -->|3+ Failures| J[INCIDENT_DETECTED Event]
    
    D --> K[Pause Orchestrator]
    G --> H
    J --> K
    
    K --> L[BULK_PAUSE_COMPLETED Event]
    L --> M{Check Antibodies}
    M -->|Found Match| N[Apply Antibody]
    M -->|No Match| O[Generate Strategies]
    
    O --> P[STRATEGIES_GENERATED Event]
    P --> Q[Sandbox Racing]
    Q --> R[WINNER_SELECTED Event]
    R --> S[Deploy Patch]
    
    N --> T[ANTIBODY_APPLIED Event]
    S --> U[PATCH_DEPLOYED Event]
    T --> V[Bulk Resume]
    U --> V
    V --> W[BULK_RESUME_COMPLETED Event]
```

### Motia Primitives Integration

**✅ Steps Primitive - Single Unit of Logic (Idempotent, Small, Reasoned)**
Each component is implemented as a focused, idempotent Motia step:

| Component | Step Type | Idempotent Logic | Single Responsibility |
|-----------|-----------|------------------|----------------------|
| Budget Guard API | API Step | Cost validation (same input = same result) | Pre-execution budget validation only |
| Budget Enforcement | Event Step | Pause workflow (safe to retry) | Handle budget exceeded events only |
| Incident Monitor | Cron Step | Pattern detection (safe to re-run) | Detect failure patterns only |
| Pause Orchestrator | Event Step | Bulk pause (safe to retry) | Pause workflows for incidents only |
| Strategy Generator | Event Step | LLM strategy creation (cached results) | Generate repair strategies only |
| Sandbox Orchestrator | Event Step | Strategy testing (isolated) | Test strategies in parallel only |
| Patch Deployer | Event Step | Configuration updates (atomic) | Deploy winning strategies only |
| Resume Orchestrator | Event Step | Workflow restoration (safe to retry) | Resume paused workflows only |

**✅ Events/Event Bus - Event Graph Connections**
Complete event-driven architecture with failure classification:

```mermaid
graph LR
    A[STEP_FAILED] --> B[Incident Monitor]
    C[BUDGET_EXCEEDED] --> B
    B --> D[INCIDENT_DETECTED]
    D --> E[Pause Orchestrator]
    E --> F[BULK_PAUSE_COMPLETED]
    F --> G{Antibody Check}
    G -->|Found| H[ANTIBODY_APPLIED]
    G -->|Not Found| I[STRATEGIES_GENERATED]
    I --> J[WINNER_SELECTED]
    J --> K[PATCH_DEPLOYED]
    H --> L[BULK_RESUME_COMPLETED]
    K --> L
```

**✅ Durable State Store/Snapshots - Workflow State Persistence**
Comprehensive state management with snapshot capabilities:

- **Workflow Snapshots**: Complete workflow state before pausing
- **Incident State**: Active incident tracking and history
- **Antibody Memory**: Learned repair strategies with confidence scores
- **Budget Tracking**: Real-time cost consumption and limits
- **Sandbox Results**: Strategy testing outcomes and fitness scores

**✅ Workflows & Orchestration - Durable Long-Running Flows**
Multi-step orchestration with branching and pausing:

- **Incident Resolution Workflow**: Detection → Pause → Repair → Deploy → Resume
- **Budget Enforcement Workflow**: Validate → Prevent → Track → Report
- **Antibody Learning Workflow**: Test → Store → Apply → Update Confidence
- **Sandbox Racing Workflow**: Generate → Test Parallel → Select Winner

**✅ Scheduling/Cron & Background Jobs - Periodic Operations**
Automated monitoring and maintenance:

- **Incident Monitor Cron**: Every 30 seconds, detect failure patterns
- **Budget Reconciliation Cron**: Hourly, reconcile cost tracking
- **Antibody Cleanup Cron**: Daily, remove low-confidence antibodies
- **Audit Consolidation Cron**: Nightly, consolidate audit logs

**✅ Streams (SSE/WebSocket) - Live Telemetry and UX**
Real-time progress monitoring and debugging:

- **Incident Progress Stream**: Live incident detection and resolution
- **Strategy Racing Stream**: Real-time sandbox testing results
- **Cost Metrics Stream**: Live budget consumption and savings
- **Audit Trail Stream**: Real-time system decision logging

**✅ Polyglot Steps & Agent Integration - Multi-Language Support**
LLM and external service integration:

- **Strategy Generator**: LLM integration for repair strategy creation
- **Cost Estimator**: External pricing API integration
- **Workflow Engine**: Integration with existing workflow systems
- **Notification Services**: Email/Slack integration for escalations

**✅ Observability & Time-Travel - Complete Causal Trace**
Full system observability with replay capabilities:

- **Causal Tracing**: Every decision linked to triggering events
- **Step Input/Output Logging**: Complete data flow tracking
- **Replay Capability**: Re-run incident resolution with different strategies
- **Fork Capability**: Test alternative resolution paths
- **Who/What Changed**: Full attribution of all system changes

## Components and Interfaces

### 1. Budget Guard Layer

**Purpose**: Preventive cost control that stops runaway expenses before they occur.

**API Step: Budget Validation**
```typescript
// steps/budget/validate-budget.step.ts
export const config: ApiRouteConfig = {
  name: 'ValidateBudget',
  type: 'api',
  method: 'POST',
  path: '/workflows/:workflowId/validate-budget',
  emits: ['budget-exceeded'],
  bodySchema: z.object({
    stepName: z.string(),
    modelType: z.enum(['gpt-4', 'gpt-3.5-turbo', 'claude-sonnet']),
    inputTokens: z.number(),
    estimatedDuration: z.number()
  }),
  responseSchema: {
    200: z.object({ allowed: z.boolean(), estimatedCost: z.number() }),
    403: z.object({ error: z.string(), preventedCost: z.number() })
  }
}
```

**Event Step: Budget Enforcement**
```typescript
// steps/budget/enforce-budget.step.ts
export const config: EventConfig = {
  name: 'EnforceBudget',
  type: 'event',
  subscribes: ['budget-exceeded'],
  emits: ['workflow-paused'],
  input: z.object({
    workflowId: z.string(),
    preventedCost: z.number(),
    budgetType: z.enum(['workflow', 'workflow-type', 'tenant'])
  })
}
```

### 2. Detection Layer

**Cron Step: Incident Monitor**
```typescript
// steps/monitoring/incident-monitor.step.ts
export const config: CronConfig = {
  name: 'IncidentMonitor',
  type: 'cron',
  cron: '*/30 * * * * *', // Every 30 seconds
  emits: ['incident-detected'],
  flows: ['incident-management']
}
```

**Detection Algorithm**:
1. Query STEP_FAILED and BUDGET_EXCEEDED events from last 5 minutes
2. Group by (step_name, error_type, workflow_type)
3. Generate incident signature: SHA256(step_name + error_type + workflow_type)
4. If count >= 3, emit INCIDENT_DETECTED event

### 3. Pause Layer

**Event Step: Pause Orchestrator**
```typescript
// steps/orchestration/pause-orchestrator.step.ts
export const config: EventConfig = {
  name: 'PauseOrchestrator',
  type: 'event',
  subscribes: ['incident-detected'],
  emits: ['bulk-pause-completed'],
  input: z.object({
    incidentId: z.string(),
    signature: z.string(),
    affectedWorkflowIds: z.array(z.string()),
    errorType: z.enum(['RATE_LIMIT_ERROR', 'TIMEOUT_ERROR', 'BUDGET_EXCEEDED'])
  })
}
```

**Pause Process**:
1. For each affected workflow: take state snapshot
2. Set workflow status to 'PAUSED'
3. Stop step execution immediately
4. Store pause metadata in state management
5. Emit BULK_PAUSE_COMPLETED event

### 4. Repair Generation Layer

**Event Step: Strategy Generator**
```typescript
// steps/repair/strategy-generator.step.ts
export const config: EventConfig = {
  name: 'StrategyGenerator',
  type: 'event',
  subscribes: ['bulk-pause-completed'],
  emits: ['strategies-generated'],
  input: z.object({
    incidentId: z.string(),
    errorDetails: z.string(),
    affectedStepCode: z.string(),
    errorType: z.string()
  })
}
```

**Strategy Types Generated**:
- **Model Swap**: Switch to different LLM provider
- **Timeout Adjustment**: Increase/decrease timeout values
- **Retry Logic**: Add exponential backoff
- **Fallback Implementation**: Use alternative approach
- **Parameter Tuning**: Adjust batch sizes, rate limits

### 5. Immune System Racing Layer

**Event Step: Sandbox Orchestrator**
```typescript
// steps/immune/sandbox-orchestrator.step.ts
export const config: EventConfig = {
  name: 'SandboxOrchestrator',
  type: 'event',
  subscribes: ['strategies-generated'],
  emits: ['winner-selected', 'escalate-to-human'],
  input: z.object({
    incidentId: z.string(),
    strategies: z.array(z.object({
      strategyId: z.string(),
      type: z.string(),
      patchCode: z.string(),
      description: z.string()
    }))
  })
}
```

**Racing Process**:
1. Create 5 isolated workflow instances
2. Apply one strategy patch to each instance
3. Run in parallel with 60-second timeout
4. Monitor: success/failure, duration, cost
5. Calculate fitness scores: `(success ? 1000 : 0) - cost - (duration/10)`
6. Select highest scoring strategy as winner

### 6. Deployment Layer

**Event Step: Patch Deployer**
```typescript
// steps/deployment/patch-deployer.step.ts
export const config: EventConfig = {
  name: 'PatchDeployer',
  type: 'event',
  subscribes: ['winner-selected'],
  emits: ['patch-deployed'],
  input: z.object({
    incidentId: z.string(),
    winningStrategy: z.object({
      strategyId: z.string(),
      patchCode: z.string(),
      fitnessScore: z.number()
    })
  })
}
```

### 7. Resume Layer

**Event Step: Resume Orchestrator**
```typescript
// steps/orchestration/resume-orchestrator.step.ts
export const config: EventConfig = {
  name: 'ResumeOrchestrator',
  type: 'event',
  subscribes: ['patch-deployed', 'antibody-applied'],
  emits: ['bulk-resume-completed'],
  input: z.object({
    incidentId: z.string(),
    affectedWorkflowIds: z.array(z.string())
  })
}
```

### 8. Real-time Streaming

**Stream: Incident Progress**
```typescript
// steps/streams/incident-progress.stream.ts
export const config: StreamConfig = {
  name: 'incidentProgress',
  schema: z.object({
    incidentId: z.string(),
    phase: z.enum(['detected', 'paused', 'racing', 'deployed', 'resumed']),
    timestamp: z.string(),
    details: z.record(z.any())
  }),
  baseConfig: { storageType: 'default' }
}
```

## Data Models

### Core Entities

**Incident Model**
```typescript
interface Incident {
  incidentId: string
  signature: string // SHA256 hash
  errorType: 'RATE_LIMIT_ERROR' | 'TIMEOUT_ERROR' | 'BUDGET_EXCEEDED'
  affectedWorkflowType: string
  affectedWorkflowIds: string[]
  status: 'DETECTED' | 'RACING' | 'RESOLVED' | 'ESCALATED'
  detectedAt: string
  resolvedAt?: string
  resolutionMethod: 'antibody' | 'race_winner' | 'manual' | 'budget_increase'
  costSaved: number
  costPrevented: number
  strategiesTested: number
  winningStrategyId?: string
}
```

**Repair Strategy Model**
```typescript
interface RepairStrategy {
  strategyId: string
  incidentId: string
  type: 'MODEL_SWAP' | 'TIMEOUT' | 'RETRY' | 'FALLBACK' | 'PARAMETER'
  description: string
  patchCode: string // JSON patch to apply
  generationMethod: 'llm' | 'template' | 'antibody'
  confidence: number
}
```

**Sandbox Result Model**
```typescript
interface SandboxResult {
  sandboxId: string
  strategyId: string
  status: 'SUCCESS' | 'FAILED' | 'TIMEOUT'
  durationMs: number
  costIncurred: number
  fitnessScore: number
  errorMessage?: string
  completedAt: string
}
```

**Antibody Model**
```typescript
interface Antibody {
  antibodyId: string
  incidentSignature: string
  strategyCode: string
  confidenceScore: number
  timesApplied: number
  successRate: number
  avgRecoveryTimeMs: number
  createdAt: string
  lastUsedAt: string
}
```

**Budget Tracking Model**
```typescript
interface BudgetTracker {
  workflowId: string
  workflowType: string
  tenantId: string
  allocatedBudget: number
  spentBudget: number
  preventedCost: number
  lastUpdated: string
}
```

### State Management Schema

**State Groups**:
- `incidents`: Store active incident data
- `antibodies`: Store learned repair strategies
- `budgets`: Track workflow budget consumption
- `sandbox-results`: Store strategy testing outcomes
- `workflow-snapshots`: Store paused workflow states

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Based on the prework analysis, I need to perform a property reflection to eliminate redundancy before writing the final correctness properties.

**Property Reflection:**

After reviewing all properties identified in the prework, I've identified several areas where properties can be consolidated:

1. **Budget Properties (1.1-1.5)** can be combined into comprehensive budget enforcement properties
2. **Event Emission Properties (2.3, 3.5, 4.4, 6.3, 7.5)** are redundant - event emission is a side effect of the main operations
3. **Audit Logging Properties (10.1-10.5)** can be consolidated into comprehensive audit coverage
4. **Cost Tracking Properties (8.1-8.5)** overlap significantly and can be combined
5. **Streaming Properties (9.1-9.5)** are mostly redundant with the core operations they stream

**Consolidated Properties:**

Property 1: **Budget Enforcement Hierarchy**
*For any* workflow execution request, the system should check all budget levels (workflow, workflow-type, tenant) and prevent execution when any limit would be exceeded, preserving prevented cost amounts
**Validates: Requirements 1.1, 1.2, 1.4, 1.5**

Property 2: **State Preservation Round Trip**
*For any* workflow that is paused due to incidents or budget limits, taking a snapshot then resuming should restore the workflow to its exact execution state
**Validates: Requirements 1.3, 3.2, 3.4**

Property 3: **Incident Pattern Detection**
*For any* set of workflow failures, when 3 or more failures share the same error type, step name, and workflow type within the monitoring window, exactly one incident should be detected with a consistent signature
**Validates: Requirements 2.1, 2.2, 2.5**

Property 4: **Bulk Pause Consistency**
*For any* incident signature, all workflows matching that signature should be paused, and no workflows not matching should be paused
**Validates: Requirements 3.1, 3.3**

Property 5: **Strategy Generation Completeness**
*For any* detected incident, exactly 5 diverse repair strategies should be generated, each being executable code covering different approach types (model swap, timeout, retry, fallback, parameter)
**Validates: Requirements 4.1, 4.2, 4.3**

Property 6: **Sandbox Racing Fairness**
*For any* set of 5 repair strategies, each should be tested in an isolated sandbox with identical conditions, and the strategy with the highest fitness score should be selected as winner
**Validates: Requirements 5.1, 5.2, 5.3, 5.4, 5.5**

Property 7: **Deployment Atomicity**
*For any* winning strategy, either the patch is successfully applied to production and all affected workflows resume, or no changes are made and escalation occurs
**Validates: Requirements 6.1, 6.2, 6.5**

Property 8: **Antibody Learning Cycle**
*For any* successfully resolved incident, an antibody should be stored, and when the same incident signature occurs again, the antibody should be applied directly if confidence > 0.80
**Validates: Requirements 7.1, 7.2, 7.3, 7.4**

Property 9: **Cost Accounting Accuracy**
*For any* system operation (budget enforcement, incident resolution), both reactive cost saved and proactive cost prevented should be calculated and tracked separately with mathematical accuracy
**Validates: Requirements 8.1, 8.2, 8.3, 8.4**

Property 10: **Audit Trail Completeness**
*For any* incident from detection through resolution, all phases, decisions, strategy details, and cost impacts should be logged with timestamps in a searchable format
**Validates: Requirements 10.1, 10.2, 10.3, 10.4, 10.5**

## Error Handling

### Error Categories and Responses

**1. Budget Enforcement Errors**
- **Scenario**: Cost estimation fails or budget data unavailable
- **Response**: Fail-safe to deny execution, log error, emit escalation event
- **Recovery**: Manual budget verification and system restart

**2. Incident Detection Errors**
- **Scenario**: Event query failures or signature generation errors
- **Response**: Continue monitoring, log error, retry on next cycle
- **Recovery**: Automatic retry with exponential backoff

**3. Strategy Generation Errors**
- **Scenario**: LLM API failures or invalid strategy generation
- **Response**: Escalate to human intervention immediately
- **Recovery**: Manual strategy creation or incident resolution

**4. Sandbox Racing Errors**
- **Scenario**: Sandbox creation failures or strategy execution errors
- **Response**: Mark failed strategies, continue with successful ones
- **Recovery**: If all fail, escalate to human intervention

**5. Deployment Errors**
- **Scenario**: Patch application failures or configuration errors
- **Response**: Rollback any partial changes, escalate to human
- **Recovery**: Manual patch verification and redeployment

**6. Antibody System Errors**
- **Scenario**: Antibody storage/retrieval failures
- **Response**: Fall back to strategy generation, log error
- **Recovery**: Automatic retry with state management recovery

### Error Propagation Strategy

All errors follow a consistent pattern:
1. **Immediate**: Log error with full context
2. **Containment**: Prevent error from affecting other workflows
3. **Notification**: Emit appropriate escalation events
4. **Recovery**: Attempt automatic recovery where safe
5. **Escalation**: Human intervention for critical failures

### Circuit Breaker Patterns

- **Budget Guard**: Fails closed (denies execution) on errors
- **Incident Detection**: Continues operation, logs errors
- **Strategy Generation**: Fails open (escalates) on errors
- **Sandbox Racing**: Partial failure tolerance
- **Deployment**: Fails closed (no changes) on errors

## Testing Strategy

### Dual Testing Approach

The AI Incident Commander requires both unit testing and property-based testing to ensure correctness across the complex distributed system.

**Unit Testing Focus:**
- API endpoint validation and error responses
- Event handler logic and state transitions
- Cost calculation algorithms
- Incident signature generation
- Strategy patch application
- Database operations and state management

**Property-Based Testing Focus:**
- Universal properties that must hold across all inputs
- Complex workflow interactions and edge cases
- Concurrent operation safety
- State consistency across distributed operations
- Cost accounting accuracy across scenarios

### Property-Based Testing Framework

**Framework**: fast-check (JavaScript/TypeScript)
**Configuration**: Minimum 100 iterations per property test
**Tagging**: Each property test tagged with format: `**Feature: ai-incident-commander, Property {number}: {property_text}**`

### Testing Infrastructure

**Test Environment Setup:**
- Isolated Motia instances for each test suite
- Mock LLM services for strategy generation
- Simulated workflow execution environment
- In-memory state management for fast testing
- Event capture and verification system

**Test Data Generation:**
- Random workflow configurations and states
- Varied error patterns and incident scenarios
- Different budget hierarchies and limits
- Diverse strategy types and outcomes
- Multiple concurrent incident scenarios

### Integration Testing

**End-to-End Scenarios:**
- Complete incident lifecycle from detection to resolution
- Multiple concurrent incidents with different signatures
- Budget enforcement across various workflow types
- Antibody learning and application cycles
- System recovery from various failure modes

**Performance Testing:**
- High-volume workflow monitoring (1000+ workflows)
- Concurrent incident processing
- Strategy racing performance under load
- State management scalability
- Real-time streaming performance

### Mocking Strategy

**External Dependencies:**
- LLM API calls for strategy generation
- Workflow execution engines
- Cost estimation services
- Time-dependent operations (cron scheduling)

**Internal Components:**
- State management for isolated testing
- Event emission and subscription
- Stream publishing for UI testing
- Database operations for unit tests

This comprehensive testing strategy ensures the AI Incident Commander operates correctly under all conditions while maintaining the performance and reliability required for production AI workflow management.