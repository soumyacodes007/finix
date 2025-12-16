# AI Incident Commander - Source Code Structure

This directory contains the implementation of the AI Incident Commander system for Motia.

## Directory Structure

```
src/
├── types/           # TypeScript type definitions and Zod schemas
│   ├── incident.ts  # Incident-related types and schemas
│   ├── strategy.ts  # Repair strategy and sandbox result types
│   ├── antibody.ts  # Antibody memory system types
│   ├── budget.ts    # Budget tracking and validation types
│   ├── workflow.ts  # Workflow state and operation types
│   ├── events.ts    # System event types
│   └── index.ts     # Exports all types
├── utils/           # Shared utility functions
│   ├── incident-signature.ts  # Incident signature generation
│   ├── fitness-scoring.ts     # Strategy fitness calculation
│   ├── cost-estimation.ts     # Cost estimation utilities
│   └── index.ts              # Exports all utilities
├── test/            # Testing utilities and validation
│   ├── setup.ts     # Fast-check configuration and arbitraries
│   ├── utils.test.ts         # Property-based tests for utilities
│   └── validate-setup.ts     # Setup validation script
└── steps/           # Motia step implementations (to be created)
    ├── budget/      # Budget guard layer steps
    ├── monitoring/  # Incident detection steps
    ├── orchestration/ # Pause/resume orchestration steps
    ├── repair/      # Strategy generation steps
    ├── immune/      # Sandbox racing and antibody steps
    ├── deployment/  # Patch deployment steps
    └── streams/     # Real-time streaming configurations
```

## Core Components

### Types (`src/types/`)
- **Incident Types**: Core incident data models with Zod validation
- **Strategy Types**: Repair strategy and sandbox testing models
- **Antibody Types**: Immune system memory and learning models
- **Budget Types**: Cost tracking and budget enforcement models
- **Workflow Types**: Workflow state management models
- **Event Types**: System event definitions for event-driven architecture

### Utilities (`src/utils/`)
- **Incident Signature**: Deterministic signature generation for incident grouping
- **Fitness Scoring**: Strategy evaluation and winner selection algorithms
- **Cost Estimation**: Model-based cost calculation and budget validation

### Testing (`src/test/`)
- **Property-Based Testing**: Fast-check configuration for comprehensive testing
- **Test Arbitraries**: Random data generators for all system types
- **Validation Scripts**: Setup verification and utility testing

## Key Features

### 🔒 Type Safety
All data models use Zod schemas for runtime validation and TypeScript for compile-time safety.

### 🧪 Property-Based Testing
Comprehensive testing using fast-check with 100+ iterations per property test.

### 🎯 Deterministic Behavior
Incident signatures and fitness scoring use deterministic algorithms for consistent results.

### 📊 Cost Awareness
Built-in cost estimation for different LLM models and execution patterns.

### 🔄 Event-Driven Architecture
Designed for Motia's event system with clear event types and data schemas.

## Usage

### Import Types
```typescript
import { Incident, RepairStrategy, Antibody } from './types/index.js'
```

### Import Utilities
```typescript
import { generateIncidentSignature, calculateFitnessScore } from './utils/index.js'
```

### Run Validation
```bash
npx tsx src/test/validate-setup.ts
```

## Next Steps

1. Implement Motia steps in the `steps/` directory
2. Create API endpoints for system management
3. Set up real-time streaming configurations
4. Add comprehensive property-based tests for each step
5. Integrate with Motia's state management and event system

## Design Principles

- **Idempotent Operations**: All steps can be safely retried
- **Event-Driven Flow**: Components communicate via Motia events
- **State Preservation**: Workflow snapshots enable pause/resume
- **Learning System**: Antibodies improve system performance over time
- **Cost Consciousness**: Budget enforcement prevents runaway expenses