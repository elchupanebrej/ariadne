---
name: ariadne-dependencies
description: "Ariadne: Coupling analysis and change radius calculation. Maps static, dynamic, schema, deployment, and event dependencies across module boundaries. Requires the `ariadne-reasoning` CLI."
---

# Ariadne: Dependencies

Inherits core vocabulary, provenance lattice, and invariants from the `ariadne` skill (`.agents/skills/ariadne/rules/governance.md`).

## Trigger & Purpose

Use Dependencies before changing a core component, schema, boundary, or deployment unit when the change radius is large or unclear. Dependencies MUST distinguish relationships that are required by behavioral invariants from accidental coupling.

## Coupling Analysis Procedure

1. **Record Scope:** Record changed module, candidate mechanism, owner, and invariant.
2. **Matrix Construction:** Build a dependency matrix across coupling classes (static, dynamic, data, deployment, event, migration).
3. **Transitive Traversal:** Trace transitive consumers and providers. Compute the change radius as the set of affected modules, schemas, deployments, events, and external contracts.
4. **Data Ownership:** Identify the authoritative data owner. Critical data SHOULD have one service owner and an explicit Anti-Corruption Layer (ACL) at each boundary.
5. **Enforce Linkage:** Link every critical requirement to the mechanism that enforces it. Mark missing links as `UNK-*` or `ASM-*`.
6. **Decouple Accidental Dependencies:** Remove accidental co-change coupling only when required behavior and ownership remain explicit.

## High-Radius Contract

For a high or architectural change radius, the dependency artifact MUST include a Design Structure Matrix (DSM) covering the coupling classes above. Apply Parnas information hiding to assign each volatile decision to one module boundary, and record the resulting boundary contract and owner.

## Coupling Classes

| Class | Inspection Checklist |
| --- | --- |
| **Schema coupling** | Tables, fields, serialization, forward/backward compatibility |
| **Data ownership** | Writers, single source of truth, retention, reconciliation |
| **Deployment coupling** | Release sequence, runtime versions, feature flags, rollback |
| **Event coupling** | Topics, event ordering, at-least-once retries, consumer schemas |
| **Migration coupling** | Backfill scripts, dual-write windows, read switchover, contract/cleanup |
| **Static coupling** | Imports, shared types, build targets, package dependencies |
| **Dynamic coupling** | RPC calls, queues, locks, timeouts, cascading failure propagation |

## DEP Card Schema

A `DEP-*` card MUST contain:
- Changed component, owner, and analyzed coupling classes;
- Direct and transitive dependents;
- Comprehensive change radius;
- Boundary contracts and Anti-Corruption Layers;
- Invariants that must be preserved during transition;
- Linked `EVDREQ-*` items.

A dependency is not proof of failure; its operational risk remains `ASSUMED` until empirical evidence supports it.

## CLI Operations

* `ariadne node add DEP <DEP-id> --title "<Title>" --payload '{"statement": "<Dependency>", "provenance_type": "FACT", "coupling_type": "schema|deployment|event", "change_radius": 2}'` — Register dependency boundary.
* `ariadne edge add <CAN-id> references <DEP-id>` — Link the candidate to its dependency record. Model executable prerequisites as proposition nodes and link them with `depends_on`.
* `ariadne coverage <FRAME-id>` — Analyze dependency coverage and unmapped boundaries across the module frame.

Run `ariadne node add --help` or `ariadne coverage --help` to inspect CLI options and argument flags.

## Semantic Gate

The Semantic Gate MUST reject any core architectural change that lacks an explicit owner, a computed change radius, or boundary contracts for each affected coupling class.
