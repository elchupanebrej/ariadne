# Continuous Assimilation State Lifecycle and Drift Daemon

Type: grilling
Status: resolved
Blocked by: 01-substrate-diff-and-equivalence, 03-moirai-golden-path-rebuilding
Labels: wayfinder:grilling

## Question

How does the system track ingested sources, versions, provenance digests, and upstream drift? What state machine transitions (Draft -> Digesting -> Diffing -> Re-weaving -> Verified -> Committed) manage the atomic update of the Metis Substrate and Ariadne's Thread whenever a source updates or a new skill pack is introduced?

## Context

Assimilation is an ongoing, continuous process rather than a one-time import. Upstream repositories evolve, new skills are added, and bugs are patched. The system needs a robust provenance tracking model that identifies when an upstream source has drifted, computes an incremental diff, and triggers a re-weaving of Ariadne's Thread with full rollback safety and Talos architectural verification.

## Answer

### 1. Continuous Assimilation Lifecycle State Machine (FSM)

The continuous assimilation lifecycle is modeled as a deterministic Finite State Machine (FSM) governing atomic state changes across the Metis Substrate, Chimera synthesis engine, Proteus command projections, and Ariadne's Thread (Moirai). 

```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> DETECTED: Upstream Git Commit Drift Detected
    DETECTED --> DIGESTING: Initialize Staging Directory & AST Extraction
    DIGESTING --> DIFFING: AST Decomposed into B1–B9 Atoms
    DIGESTING --> ROLLED_BACK: AST Parse Error / Syntax Failure
    
    DIFFING --> RE_WEAVING: Pure Intra-Source Deterministic AST Matches (Fast-Path)
    DIFFING --> AWAITING_ADJUDICATION: Cross-Source Semantic Divergence Detected (ADR-0031)
    DIFFING --> ROLLED_BACK: Diff Engine Failure
    
    AWAITING_ADJUDICATION --> RE_WEAVING: Judgment Submitted & Validated via CLI Handshake
    AWAITING_ADJUDICATION --> ROLLED_BACK: Adjudication Timeout / Operator Abort
    
    RE_WEAVING --> VERIFYING: Staged Substrate, Proteus Projections & Moirai Thread Generated
    RE_WEAVING --> ROLLED_BACK: Synthesis or Kahn DAG Cycle Detected
    
    VERIFYING --> COMMITTED: Talos 4-Gate Invariant Barrier 100% PASS
    VERIFYING --> ROLLED_BACK: B7 Test Failure or npm run test:arch Failure
    
    COMMITTED --> [*]: Atomic POSIX Swap & Git Plumbing Commit
    ROLLED_BACK --> [*]: Staging Directory Cleared & Error Logged to Audit Ledger
```

#### FSM State Definitions & Invariants

| State | Responsibility | Invariants & Transition Gates | Next States |
| :--- | :--- | :--- | :--- |
| `IDLE` | Background daemon polling / waiting for manual CLI trigger. | No active lockfile or active session manifest. | `DETECTED` |
| `DETECTED` | Identifies new commit SHA in target upstream repository (`target_branch`). | Validates `repo_url` and records `old_commit_sha` and `new_commit_sha`. | `DIGESTING`, `ROLLED_BACK` |
| `DIGESTING` | Daedalus parses changed files into B1–B9 AST basis atoms. | ASTs must parse without syntax errors into `CanonicalIRDocument`. | `DIFFING`, `ROLLED_BACK` |
| `DIFFING` | Metis compares candidate atoms against existing equivalence classes. | Deduplicates identical hashes. Prepares candidate pairs if cross-source. | `RE_WEAVING`, `AWAITING_ADJUDICATION`, `ROLLED_BACK` |
| `AWAITING_ADJUDICATION` | Pauses pipeline when ADR-0031 external LLM adjudication is required. | CLI emits `adjudication-request.json`; no internal heuristics applied. | `RE_WEAVING`, `ROLLED_BACK` |
| `RE_WEAVING` | Moirai recalculates Ariadne's Thread; Chimera synthesizes modal cores; Proteus updates `commands.json`. | Must produce valid `master-thread.json`, `commands.json`, and staged `SKILL.md` files. | `VERIFYING`, `ROLLED_BACK` |
| `VERIFYING` | Talos executes the 4-Gate Invariant Barrier in the staging environment. | All 4 gates must pass with 100% assertion success and zero architectural violations. | `COMMITTED`, `ROLLED_BACK` |
| `COMMITTED` | Atomic promotion of staging directory into `.harness-lab/substrate/` and Git plumbing commit. | POSIX rename swap, `write-tree`/`commit-tree`/`update-ref`, ledger append. | Terminal (`IDLE`) |
| `ROLLED_BACK` | Safe cleanup of staging area on any failure; zero mutation of canonical substrate. | Canonical files untouched; failure logged with full stack trace to audit ledger. | Terminal (`IDLE`) |

```typescript
import { z } from "zod";

export const AssimilationStateSchema = z.enum([
  "IDLE",
  "DETECTED",
  "DIGESTING",
  "DIFFING",
  "AWAITING_ADJUDICATION",
  "RE_WEAVING",
  "VERIFYING",
  "COMMITTED",
  "ROLLED_BACK",
]);
export type AssimilationState = z.infer<typeof AssimilationStateSchema>;
```

---

### 2. Transactional Staging Area & Rollback Architecture

To guarantee zero corruption of the running environment (critical on WSL/9p mounts where file operations must be minimized), all mutations occur in an isolated staging workspace before promotion.

#### Staging Directory Layout (`.harness-lab/staging/<session-id>/`)

```
.harness-lab/staging/<session-id>/
├── session.json                      # Live session manifest & FSM state
├── adjudication-request.json         # Emitted candidate pairs for LLM judge (if any)
├── adjudication-submission.json      # Structured judgment received via CLI handshake
├── skills/                           # Staged physical micro-skills
│   └── <slug>/
│       ├── SKILL.md                  # Frontmatter with dependencies, contexts, and provenance
│       ├── scripts/                  # Hermetic local scripts
│       └── tests/                    # B7 autonomous test suite
├── thread/
│   └── master-thread.json            # Proposed Ariadne's Thread FSM
├── projections/
│   └── commands.json                 # Proposed Proteus command projection table
├── provenance.json                   # Proposed updated provenance Merkle index
└── verification-attestation.json     # Signed Talos verification result
```

#### Session Manifest Schema & Concurrency Control

```typescript
export const SessionLockInfoSchema = z.object({
  pid: z.number().int().positive(),
  hostname: z.string().min(1),
  started_at: z.string().datetime({ offset: true }),
  last_heartbeat: z.string().datetime({ offset: true }),
  ttl_seconds: z.number().int().positive().default(300),
});

export const AssimilationSessionManifestSchema = z.object({
  session_id: z.string().uuid(),
  state: AssimilationStateSchema,
  framework_slug: z.string().regex(/^[a-z0-9_-]+$/),
  source_target: z.object({
    repo_url: z.string().min(1),
    target_branch: z.string().min(1),
    old_commit_sha: z.string().regex(/^[a-f0-9]{40}$/).nullable(),
    new_commit_sha: z.string().regex(/^[a-f0-9]{40}$/),
  }),
  lock_info: SessionLockInfoSchema,
  staged_paths: z.object({
    staging_root: z.string(),
    skills_dir: z.string(),
    thread_manifest: z.string(),
    projections_file: z.string(),
    provenance_file: z.string(),
  }),
  quarantined_atoms_count: z.number().int().nonnegative().default(0),
  error_details: z.string().nullable().default(null),
});
export type AssimilationSessionManifest = z.infer<typeof AssimilationSessionManifestSchema>;
```

#### Stale Lock Recovery
When a daemon cycle or CLI invocation begins:
1. It inspects `.harness-lab/staging/`. If an active `session.json` exists, it computes `elapsed = now - last_heartbeat`.
2. If `elapsed > ttl_seconds` or the process PID is dead (`kill(pid, 0) === ESRCH`), the lock is declared `STALE`.
3. The engine logs an emergency eviction event to `.harness-lab/daemon/audit-ledger.jsonl`, securely removes `.harness-lab/staging/<session-id>/`, and unlocks the pipeline.

#### Atomic Promotion & Git Plumbing Recipe
When `state === "VERIFYING"` and Talos issues a passing `VerificationAttestation.json`:
1. **POSIX File Promotion**:
   - Staged micro-skills are moved into `.harness-lab/substrate/skills/`.
   - `master-thread.json` is atomically renamed into `.harness-lab/substrate/thread/master-thread.json`.
   - `commands.json` is atomically renamed into `.harness-lab/substrate/projections/commands.json`.
   - `provenance.json` is atomically renamed into `.harness-lab/substrate/provenance.json`.
   - `.harness-lab/registry.json` is updated with `pinned_commit_sha: new_commit_sha`.
2. **Git Plumbing Commit** (bypassing porcelain to avoid 9p hangs):
   ```bash
   git add .harness-lab/substrate .harness-lab/registry.json
   TREE_SHA=$(git write-tree)
   COMMIT_SHA=$(git commit-tree $TREE_SHA -p HEAD -m "chore(substrate): assimilate ${framework_slug} at ${new_commit_sha}")
   git update-ref HEAD $COMMIT_SHA
   ```
3. **Session Finalization**:
   - Manifest state transitions to `COMMITTED`.
   - Audit ledger appends success record.
   - Staging directory is unlinked.

---

### 3. Talos 4-Gate Invariant Barrier

Transition from `VERIFYING` to `COMMITTED` is strictly gated by Talos executing four non-compensatory oracles against the staging directory:

```typescript
export const TalosGateResultSchema = z.object({
  gate_name: z.enum([
    "SCHEMA_AND_AST_GATE",
    "KAHN_DAG_CHAINABILITY_GATE",
    "B7_AUTONOMOUS_TESTS_GATE",
    "ARCHITECTURE_ORACLE_AND_BENCHMARK_GATE",
  ]),
  passed: z.boolean(),
  duration_ms: z.number().nonnegative(),
  assertions_evaluated: z.number().int().positive(),
  violations: z.array(z.string()),
});

export const TalosVerificationAttestationSchema = z.object({
  attestation_id: z.string().uuid(),
  session_id: z.string().uuid(),
  evaluated_at: z.string().datetime({ offset: true }),
  all_gates_passed: z.boolean(),
  gates: z.array(TalosGateResultSchema),
  tested_skills: z.array(z.string()),
  thread_evidentiary_rung: z.number().int().min(1).max(10),
  hysteresis_delta: z.number().nullable(),
});
export type TalosVerificationAttestation = z.infer<typeof TalosVerificationAttestationSchema>;
```

#### Gate 1: Schema & AST Gate
- Validates that every staged `SKILL.md` contains frontmatter satisfying `MicroSkillDependencySchema`, `ContextInContractSchema`, and `ContextOutContractSchema`.
- Validates JSON schemas for `master-thread.json`, `commands.json`, and `provenance.json`.

#### Gate 2: Kahn DAG & Context Chainability Gate (Issue 05)
- Runs topological sort over all declared `dependencies: [...]` in staged skills to assert DAG acyclicity.
- Evaluates Context Pointer transitivity: asserts that for every macro-phase in `master-thread.json`, preceding output context pointers strictly satisfy succeeding input context pointers ($\text{Output}(P_i) \supseteq \text{Input}(P_{i+1})$).

#### Gate 3: B7 Autonomous Verification Suites
- Executes the local Vitest suite under `.harness-lab/staging/<session-id>/skills/<slug>/tests/*.test.ts` for every new or modified micro-skill.
- Requires 100% test passage. A single assertion failure triggers `ROLLED_BACK`.

#### Gate 4: Architecture Oracle & Shadow Benchmark (Issue 03)
- Executes repo-wide architecture invariant suite: `npm run test:arch` (ADR-0017 engine-only imports, forbidden cyclic references).
- If Moirai proposed a change to Ariadne's Thread, runs the Talos Shadow Benchmark Trial against golden fixtures to enforce the two-tiered objective function:
  1. $\text{Rung}(C) \ge \text{Rung}(I)$ (unconditional epistemic gate).
  2. If $\text{Rung}(C) = \text{Rung}(I)$, requires prompt token savings $\ge 15\%$ via the Context Pointer Protocol.

---

### 4. Provenance Tracking Model & Merkle Architecture

Provenance forms a tamper-evident Merkle hierarchy linking upstream git commits down to individual atomic rules and macro-phase executions.

```
Upstream Git Commit (registry.json)
  └── Source File AST
        └── Canonical AST Hash (B1–B9 basis atom)
              ├── Physical SKILL.md Frontmatter (Dual-Linked)
              ├── Central Provenance Index (provenance.json)
              └── Ariadne's Thread Phase Provenance (master-thread.json)
```

#### Central Provenance Registry (`.harness-lab/substrate/provenance.json`)

```typescript
export const ComponentProvenanceRecordSchema = z.object({
  component_id: z.string(), // e.g. "atom:tdd-cycle"
  dimension: z.string(), // "B1" through "B9"
  canonical_ast_hash: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  primary_source: z.object({
    framework_id: z.string(),
    framework_slug: z.string(),
    commit_sha: z.string().regex(/^[a-f0-9]{40}$/),
    source_path: z.string(),
    line_range: z.tuple([z.number().int().positive(), z.number().int().positive()]),
  }),
  lineage_sources: z.array(z.object({
    framework_id: z.string(),
    commit_sha: z.string().regex(/^[a-f0-9]{40}$/),
    relation: z.enum(["IDENTICAL", "EXTENSION", "ALTERNATIVE_MODE", "CONTRADICTION", "NOVEL"]),
    discovered_at: z.string().datetime({ offset: true }),
  })).default([]),
});

export const ProvenanceIndexSchema = z.object({
  schema_version: z.literal("1.0.0"),
  updated_at: z.string().datetime({ offset: true }),
  framework_revisions: z.record(z.string(), z.object({
    repo_url: z.string(),
    last_assimilated_commit: z.string().regex(/^[a-f0-9]{40}$/),
    assimilated_at: z.string().datetime({ offset: true }),
    total_components_extracted: z.number().int().nonnegative(),
  })),
  components: z.record(z.string(), ComponentProvenanceRecordSchema),
});
export type ProvenanceIndex = z.infer<typeof ProvenanceIndexSchema>;
```

#### Physical `SKILL.md` Dual-Linking Frontmatter
Every generated physical micro-skill declares its provenance in YAML frontmatter, making each bundle self-describing:

```yaml
---
name: tdd
description: Canonical test-driven development red-green-refactor cycle.
provenance:
  canonical_ast_hash: "sha256:4b227777d4dd1fc61c6f884f48641d02b4d121d3fd328cb08b5531fcacdabf8a"
  primary_source:
    framework_id: "fmk:mattpocock-skills"
    commit_sha: "49dd158d1076134a641b33efb035946536778336"
    source_path: "skills/tdd/SKILL.md"
  lineage_sources:
    - framework_id: "fmk:obra-superpowers"
      commit_sha: "8e7c10b2a3d0f04c6e1122a9f538e12d44901bca"
      relation: "ALTERNATIVE_MODE"
---
```

---

### 5. Drift Daemon & Resumption Handshake (ADR-0031)

The Drift Daemon (`src/evolution-lab/daemon/`) operates either as a standing background process, a scheduled timer, or a CI job (`npm run assimilate --poll`).

#### Fast-Path (Pure Intra-Source Updates)
If an upstream repository receives a commit where modified files produce AST changes classified deterministically as `IDENTICAL` (e.g. documentation typos, non-normative prose adjustments) or purely novel independent micro-skills without cross-source conflicts:
- The daemon transitions `DETECTED` $\to$ `DIGESTING` $\to$ `DIFFING` $\to$ `RE_WEAVING` $\to$ `VERIFYING` $\to$ `COMMITTED` autonomously without operator intervention.

#### Slow-Path & Resumption Handshake (Cross-Source Semantic Divergence)
When Metis detects candidate pairs requiring ADR-0031 external LLM adjudication:
1. The daemon transitions to `AWAITING_ADJUDICATION`.
2. Emits `.harness-lab/staging/<session-id>/adjudication-request.json` containing the Top-K candidate pairs and context snippets.
3. Dispatches a notification (Drift Alert / Webhook) and remains idle with an active TTL heartbeat.
4. An external LLM agent (or operator) reviews the candidates and submits the structured judgment via CLI:
   ```bash
   npx tsx src/evolution-lab/cli/index.ts resume-assimilation \
     --session-id "<session-id>" \
     --submission "./judgments.json"
   ```
5. The CLI validates `JudgmentSubmissionSchema` (checking candidate IDs, relation categories, and mode definitions).
6. Upon validation, the session state is updated to `RE_WEAVING`, advancing through Talos verification to `COMMITTED`.

---

### 6. Settled Behavioral Scenarios (Gherkin)

```gherkin
Feature: Continuous Assimilation State Lifecycle and Drift Daemon

  Scenario: Fast-path autonomous assimilation on non-divergent upstream commit
    Given the Drift Daemon is monitoring framework "fmk:mattpocock-skills" on branch "main"
      And the current pinned commit is "49dd158..."
     When upstream advances to commit "5a1b2c3..." with cosmetic doc changes to "tdd"
     Then the daemon transitions the session to "DETECTED" and creates staging directory ".harness-lab/staging/<session-id>/"
      And Daedalus decomposes the files into AST atoms in "DIGESTING"
      And Metis evaluates diffs in "DIFFING", establishing "IDENTICAL" AST equivalence
      And the state machine skips "AWAITING_ADJUDICATION" and transitions directly to "RE_WEAVING"
      And Talos executes the 4-Gate Invariant Barrier ("VERIFYING") with 100% assertion success
      And the system performs an atomic POSIX promotion and git plumbing commit in "COMMITTED"
      And the staging directory is unlinked and the audit ledger records a success event.

  Scenario: Adjudication pause and resumption handshake on semantic conflict (ADR-0031)
    Given an assimilation session is triggered for new framework "fmk:obra-superpowers"
     When Metis detects competing code review policies during "DIFFING"
     Then Metis generates candidate batch ".harness-lab/staging/<session-id>/adjudication-request.json"
      And the state machine pauses in "AWAITING_ADJUDICATION"
      And a Drift Alert is emitted with severity "WARNING"
     When an external LLM agent executes "npm run assimilate --resume <session-id> --submission judgment.json"
     Then the CLI validates the submission schema and candidate hashes
      And the state machine resumes into "RE_WEAVING" to synthesize Chimera modal cores
      And Proteus command projections are updated to route legacy commands.

  Scenario: Zero-corruption rollback on Talos verification failure
    Given an assimilation session is executing in state "VERIFYING"
      And a staged skill introduces a circular dependency violating the Kahn DAG gate
     When Talos executes Gate 2 and detects a cycle
     Then Talos marks the gate as FAILED with zero assertions passing
      And the state machine transitions immediately to "ROLLED_BACK"
      And canonical directory ".harness-lab/substrate/" and "master-thread.json" remain completely unchanged
      And the staging directory is securely deleted
      And a CRITICAL failure entry is recorded in "audit-ledger.jsonl".

  Scenario: Vendor quarantine of irreconcilable contradictions
    Given an external LLM judge classifies an incoming component as "CONTRADICTION"
     When the session executes "RE_WEAVING"
     Then the contradictory atom is rejected from the canonical Substrate Core and Ariadne's Thread
      And the atom is stored strictly in "vendor:<source>:<skill>"
      And Proteus creates a virtual facade to preserve backward command compatibility
      And Talos passes the staging suite, transitioning the session to "COMMITTED" with quarantine notes.
```

