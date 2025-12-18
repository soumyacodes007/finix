# Implementation Plan

- [x] 1. Set up project structure and core interfaces
  - Create Motia project with ES modules configuration
  - Set up TypeScript configuration for steps
  - Define core data models and interfaces (Incident, RepairStrategy, Antibody, BudgetTracker)
  - Create shared utilities for incident signature generation and fitness scoring
  - Set up testing framework with fast-check for property-based testing
  - _Requirements: 1.1, 2.2, 5.4_

- [x] 2. Implement Budget Guard Layer (Phase 1 Foundation)

- [x] 2.1 Create budget validation API step
  - Implement budget-validate.step.ts with cost estimation logic
  - Add hierarchical budget checking (workflow → workflow-type → tenant)
  - Include model-based cost estimation (GPT-4, GPT-3.5, Claude pricing)
  - _Requirements: 1.1, 1.2, 1.5_

- [x] 2.2 Write property test for budget enforcement hierarchy
  - **Property 1: Budget Enforcement Hierarchy**
  - **Validates: Requirements 1.1, 1.2, 1.4, 1.5**

- [ ] 2.3 Create budget enforcement event step
  - Implement budget-enforce.step.ts to handle BUDGET_EXCEEDED events
  - Add workflow pausing with state snapshot preservation
  - Track prevented cost amounts in state management
  - _Requirements: 1.2, 1.3, 1.4_

- [ ] 2.4 Write property test for state preservation round trip
  - **Property 2: State Preservation Round Trip**
  - **Validates: Requirements 1.3, 3.2, 3.4**

- [x] 3. Implement Detection Layer (Phase 1 Foundation)

- [x] 3.1 Create incident monitoring cron step
  - Implement incident-monitor.step.ts with 30-second cron schedule
  - Add failure pattern detection logic (3+ failures threshold)
  - Generate consistent incident signatures using SHA256
  - Query STEP_FAILED and BUDGET_EXCEEDED events
  - _Requirements: 2.1, 2.2, 2.4, 2.5_

- [x] 3.2 Write property test for incident pattern detection
  - **Property 3: Incident Pattern Detection**
  - **Validates: Requirements 2.1, 2.2, 2.5**

- [x] 3.3 Add incident detection event emission
  - Emit INCIDENT_DETECTED events with affected workflow IDs
  - Include incident signature and error classification
  - _Requirements: 2.3_

- [x] 4. Implement Pause Layer (Phase 2 Bulk Operations)

- [x] 4.1 Create pause orchestrator event step
  - Implement pause-orchestrator.step.ts subscribing to INCIDENT_DETECTED
  - Add bulk workflow pausing with state snapshots
  - Stop step execution immediately to prevent damage
  - _Requirements: 3.1, 3.2, 3.3_

- [x] 4.2 Write property test for bulk pause consistency
  - **Property 4: Bulk Pause Consistency**
  - **Validates: Requirements 3.1, 3.3**

- [x] 4.3 Add bulk pause completion events
  - Emit BULK_PAUSE_COMPLETED events after successful pausing
  - Include paused workflow count and incident metadata
  - _Requirements: 3.5_

- [x] 5. Implement Basic Resume Layer (Phase 2 Bulk Operations)

- [x] 5.1 Create resume orchestrator event step
  - Implement resume-orchestrator.step.ts for workflow restoration
  - Restore workflows from snapshots and continue execution
  - Handle both manual patches and automated repairs
  - _Requirements: 3.4_

- [x] 5.2 Add bulk resume completion events
  - Emit BULK_RESUME_COMPLETED events after successful resumption
  - Include resumed workflow count and resolution metadata
  - _Requirements: 3.5_

- [x] 6. Implement Strategy Generation Layer (Phase 4 Immune System)

- [x] 6.1 Create repair strategy generator event step
  - Implement strategy-generator.step.ts with LLM integration
  - Generate exactly 5 diverse repair strategies per incident
  - Include model swaps, timeout adjustments, retry logic, fallbacks, parameter tuning
  - Validate generated strategies as executable code patches
  - _Requirements: 4.1, 4.2, 4.3_

- [x] 6.2 Write property test for strategy generation completeness
  - **Property 5: Strategy Generation Completeness**
  - **Validates: Requirements 4.1, 4.2, 4.3**

- [x] 6.3 Add strategy generation events and error handling
  - Emit STRATEGIES_GENERATED events with complete strategy details
  - Handle LLM failures with escalation to manual intervention
  - _Requirements: 4.4, 4.5_

- [x] 7. Checkpoint - Ensure all tests pass


  - Ensure all tests pass, ask the user if questions arise.

- [x] 8. Implement Sandbox Racing Layer (Phase 4 Immune System)



- [x] 8.1 Create sandbox orchestrator event step


  - Implement sandbox-orchestrator.step.ts for parallel strategy testing
  - Create 5 isolated sandbox workflow instances
  - Apply one repair strategy to each sandbox
  - Monitor success/failure, duration, and cost for each strategy
  - _Requirements: 5.1, 5.2, 5.3_

- [x] 8.2 Write property test for sandbox racing fairness


  - **Property 6: Sandbox Racing Fairness**
  - **Validates: Requirements 5.1, 5.2, 5.3, 5.4, 5.5**

- [x] 8.3 Add fitness scoring and winner selection


  - Calculate fitness scores using formula: (success ? 1000 : 0) - cost - (duration/10)
  - Select strategy with highest fitness score as winner
  - Handle timeout scenarios (60-second limit)
  - _Requirements: 5.4, 5.5_

- [x] 8.4 Add winner selection events


  - Emit WINNER_SELECTED events with winning strategy details
  - Emit ESCALATE_TO_HUMAN events when all strategies fail
  - _Requirements: 5.5_

- [x] 9. Implement Deployment Layer (Phase 4 Immune System)




- [x] 9.1 Create patch deployer event step

  - Implement patch-deployer.step.ts for production deployment
  - Apply winning strategy patches to step configurations
  - Mark deployed patches as immune_system_generated
  - _Requirements: 6.1, 6.2_

- [x] 9.2 Write property test for deployment atomicity


  - **Property 7: Deployment Atomicity**
  - **Validates: Requirements 6.1, 6.2, 6.5**


- [x] 9.3 Add deployment completion and error handling

  - Emit PATCH_DEPLOYED events after successful deployment
  - Handle deployment failures with rollback and escalation
  - Trigger bulk resume after successful deployment
  - _Requirements: 6.3, 6.4, 6.5_

- [x] 10. Implement Antibody Memory Layer (Phase 4 Immune System)



- [x] 10.1 Create antibody storage and retrieval system


  - Implement antibody management in state store
  - Store successful strategies as antibodies with confidence scores
  - Track usage counters and success rates
  - _Requirements: 7.1, 7.4_

- [x] 10.2 Write property test for antibody learning cycle


  - **Property 8: Antibody Learning Cycle**
  - **Validates: Requirements 7.1, 7.2, 7.3, 7.4**

- [x] 10.3 Add antibody matching and application


  - Check antibody store during incident detection
  - Apply high-confidence antibodies (>0.80) directly
  - Skip strategy generation and racing for antibody matches
  - Emit ANTIBODY_APPLIED events
  - _Requirements: 7.2, 7.3, 7.5_

- [x] 11. Implement Cost Tracking System (Phase 3 Polish & Automation)



- [x] 11.1 Create comprehensive cost tracking


  - Implement cost calculation utilities for reactive and proactive savings
  - Track individual incident savings and cumulative system savings
  - Calculate cost saved from incident resolution
  - Calculate cost prevented from budget enforcement
  - _Requirements: 8.1, 8.2, 8.3_

- [x] 11.2 Write property test for cost accounting accuracy


  - **Property 9: Cost Accounting Accuracy**
  - **Validates: Requirements 8.1, 8.2, 8.3, 8.4**

- [x] 11.3 Add cost metric display and updates


  - Show separate counters for "Cost Saved" and "Cost Prevented"
  - Update cost estimates when workflows resume with new strategies
  - _Requirements: 8.4, 8.5_

- [x] 12. Implement Real-time Streaming (Phase 3 Polish & Automation)
- [x] 12.1 Create incident progress stream
  - Implement incident-progress.stream.ts for real-time updates
  - Stream incident detection, strategy racing, and resolution progress
  - Include complete incident timeline from detection through resolution
  - _Requirements: 9.1, 9.3_

- [x] 12.2 Add strategy racing and cost streams
  - Stream live strategy status, duration, cost, and fitness scores
  - Stream antibody application details for instant healing
  - Stream real-time cost metric updates
  - _Requirements: 9.2, 9.4, 9.5_

- [x] 13. Implement Audit Trail System (Phase 3 Polish & Automation)




- [x] 13.1 Create comprehensive audit logging

  - Implement audit trail collection for all incident phases
  - Log strategy details, sandbox results, and selection criteria
  - Record antibody learning process and confidence evolution
  - Log budget enforcement actions and cost impacts
  - _Requirements: 10.1, 10.2, 10.3, 10.4_



- [x] 13.2 Write property test for audit trail completeness



  - **Property 10: Audit Trail Completeness**


  - **Validates: Requirements 10.1, 10.2, 10.3, 10.4, 10.5**

- [ ] 13.3 Add audit data retrieval and search
  - Provide comprehensive incident history with searchable records
  - Enable filtering by incident type, resolution method, cost impact
  - _Requirements: 10.5_

- [x] 14. Create API Endpoints for System Management (Phase 3 Polish & Automation)






- [x] 14.1 Create workflow management APIs



  - Implement start-workflow.step.ts for launching AI workflows
  - Add pause-workflow.step.ts and resume-workflow.step.ts for manual control
  - Include workflow status and progress tracking endpoints
  - _Requirements: 3.1, 3.4_







- [x] 14.2 Create incident management APIs


  - Implement get-incidents.step.ts for incident history retrieval
  - Add manual incident resolution endpoints
  - Include incident statistics and metrics endpoints




  - _Requirements: 2.1, 10.5_

- [ ] 14.3 Create antibody management APIs
  - Implement get-antibodies.step.ts for antibody library access
  - Add antibody confidence management endpoints
  - Include antibody testing and validation endpoints
  - _Requirements: 7.1, 7.2_


- [x] 15. Final Checkpoint - Make sure all tests are passing

  - Ensure all tests pass, ask the user if questions arise.