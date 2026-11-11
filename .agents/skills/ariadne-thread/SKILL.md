---
name: ariadne-thread
description: "Use when multiple skill groups, agent corpora, or third-party harnesses must be assimilated, composed, and projected into a single canonical Ariadne's Thread (Golden Path). Drives deterministic Metis coordinator stages S00–S12 with external semantic judgments, trial verification, and generation sealing."
---

# Ariadne's Thread: Metis Composition Playbook

Ariadne's Thread represents the canonical, optimal workflow graph and finite state machine derived from assimilating multiple skill corpora. This skill is an executable operational playbook for driving the deterministic Metis composition coordinator across all 13 stages (`S00`–`S12`).

---

## 1. Architectural Foundations

### The Two-Tier Demarcation Principle (ADR-0035)
> *"Mythology is for skills, operational level is for CLI."*
* **Operational Level (CLI):** All terminal commands are strictly functional verbs and nouns under `ariadne metis <action>` (e.g. `compose`, `nav`, `sync`, `validate`).
* **Cognitive Level (Skills & Personas):** The Greek pantheon (Metis, Chimera, Proteus, Talos, Moirai, Ariadne's Thread) belongs exclusively to agent skills, prompt roles, and conceptual domain documentation (`CONTEXT.md`).
* **Internal Engines:** Implementation classes retain mythological names matching their conceptual role (`ChimeraSynthesisEngine`, `ProteusCommandDispatcher`, `MoiraiThreadingEngine`, `TalosVerificationHarness`).

### Deterministic Coordinator vs External Judgment
The Metis coordinator (`src/metis/composition/coordinator.ts`) is strictly deterministic and contains **no embedded LLM**. It prepares stage requests (`compose prepare`), validates typed submissions/receipts, hashes immutable artifacts into CAS, and advances state machines. All semantic judgments (atomization, basis audits, relation classifications, workflow proposals, comparative trials, and thread selection) must be supplied externally by the host agent as typed `WorkSubmission` JSON files.

### 9p Working Tree Guardrails
This checkout operates under a WSL2 9p mount (`/mnt/c`).
* **Never run porcelain git commands:** Never run `git status`, un-cached `git diff`, `git commit`, `git stash`, `git clean -n`, or `git add -A/./-u`.
* **Use plumbing commands:** Always use `git add <explicit-paths>`, `git write-tree`, `git commit-tree`, `git update-ref`, `git ls-files -s`, `git cat-file`, and `git diff-tree`.
* **Activation safety:** Always supply `--git-policy not-required` to `ariadne metis compose activate` to prevent git recording timeouts (`GIT_RECORDING_TIMEOUT`).

---

## 2. Storage Directory Layout

Default storage root: `DEFAULT_METIS_STORAGE_DIR = ".ariadne/metis"`.

```
.ariadne/metis/
├── registry.json                                    # Registered repository frameworks
├── snapshots/                                       # Ingested immutable source snapshots
│   └── <framework_id>/                              # e.g., fmk:group-a
│       ├── git-bare/                                # Bare git mirror
│       └── <commit_sha>/                            # Pinned full commit sha
│           ├── snapshot-manifest.json               # Manifest
│           └── source.tar                           # Unpacked snapshot archive
├── composition/                                     # Coordinator runs & CAS
│   ├── cas/                                         # Content-Addressed Store (<xx>/<sha256>)
│   └── runs/                                        # Run states (runs/<run_id>/status.json)
├── navigation/                                      # Relative projection file paths
│   ├── master-path.json                             # Canonical Thread v3 Master Path
│   ├── skill-catalog.json                           # Approved/candidate skill catalog
│   └── generation-manifest.json                     # Projection manifest with output digests
└── generations/                                     # Sealed approved closures (generation:<digest>)
    └── <64-hex-generation-digest>/
        ├── approval.json                            # ApprovedGeneration record
        ├── accepted-run.json                        # AcceptedRunProof and stage roots
        ├── cas/                                     # Retained CAS artifacts
        └── projection/                              # Pinned immutable projection
```

### Candidate Isolation Invariant
`ariadne metis nav candidate compile --out <dir>` **strictly forbids** writing directly into `.agents/skills` or the repository workspace root. The candidate output path must be an isolated directory (e.g. `/tmp/golden-candidate` or `.ariadne/metis/staging`). Violating this throws `CANDIDATE_ROOT_NOT_ISOLATED`.

---

## 3. End-to-End Execution Pipeline (S00–S12)

```mermaid
flowchart TD
    S00["S00: Snapshots Pinned (sync, compose start)"] --> S01["S01: Atomization (prepare S01 -> submit)"]
    S01 --> S02["S02: Basis Audit (prepare S02 -> submit)"]
    S02 --> S03["S03: Shared Core (prepare S03 -> submit)"]
    S03 --> S04["S04: Composition Plan (prepare S04 -> submit)"]
    S04 --> S05["S05: Bundle Compilation (compose compile)"]
    S05 --> S06["S06: Source Fidelity (trial-plan -> trials -> submit-receipts)"]
    S06 --> S07["S07: Candidate Proposals (prepare S07 -> submit)"]
    S07 --> S08["S08: Comparative Trials (prepare S08 -> submit)"]
    S08 --> S09["S09: Selection & Thread v3 (Pareto select / request_product_decision)"]
    S09 --> S10["S10: Candidate Compile (nav candidate compile)"]
    S10 --> S11["S11: Generation Seal (policy runner -> compose seal)"]
    S11 --> S12["S12: Workspace Activation (compose activate -> active-view)"]
```

### S00: Source Ingestion and Run Initialization
Register and pin immutable snapshots for each source skill group:
```bash
# Pin each framework repository
ariadne metis sync --repo <registry-slug> --commit <full-sha>
```
Create run request `request.json`:
```json
{
  "sources": [
    { "framework_id": "fmk:corpus-alpha", "commit_sha": "<sha-alpha>" },
    { "framework_id": "fmk:corpus-beta", "commit_sha": "<sha-beta>" }
  ],
  "out_dir": ".ariadne/metis/composition"
}
```
Initialize coordinator run:
```bash
ariadne metis compose start --request request.json --out .ariadne/metis/composition --json
```
Extract `run_id` from output JSON.

---

### S01–S04: Decomposition and Shared-Core Synthesis

The coordinator stage progression follows an identical command loop:
```bash
# 1. Prepare stage request
ariadne metis compose prepare --run <run-id> --stage <STAGE> --json

# 2. Inspect work request (note request_id from output)
ariadne metis compose show --request <request-id> --json

# 3. Formulate external semantic judgment and save as submission.json (see schemas below)
# 4. Submit judgment payload
ariadne metis compose submit --run <run-id> --submission submission.json --json

# 5. Advance coordinator state machine
ariadne metis compose continue --run <run-id> --json
```

*Note: `compose prepare` accepts only `S01|S02|S03|S04|S07|S08|S09`.*

---

### S05: Bundle and Realization Compilation
Stage S05 is compiled deterministically by the coordinator without external judgment:
```bash
ariadne metis compose compile --run <run-id> --json
```
This produces shared skill bundles, adapters, and source realization projections in CAS.

---

### S06: Source-Fidelity Trial Verification
Freeze trial plan, execute empirical trials, and submit execution receipts:
1. **Freeze Trial Plan**:
   ```bash
   ariadne metis compose trial-plan --plan plan.json --json
   ```
2. **Execute Trials (Dual-Tier Model)**:
   * *Primary Tier (Subagent):* Launch isolated subagent (`invoke_subagent`) to run realization tests and collect `executions.json`.
   * *Fallback Tier (Isolated Scratch):* Execute in `/tmp/ariadne-trials/<run-id>/` with 15s timeouts and zero porcelain git commands.
3. **Submit Receipts & Verify Fidelity**:
   ```bash
   ariadne metis compose submit-receipts --run <run-id> --plan plan.json --executions executions.json [--qualitative qual.json] --json
   ariadne metis compose verify-fidelity --run <run-id> --realizations realizations.json --semantic semantic.json --differential differential.json --json
   ```

---

### S07–S08: Candidate Workflows and Comparative Trials
1. **S07 Candidate Proposals**:
   ```bash
   ariadne metis compose prepare --run <run-id> --stage S07 --json
   ariadne metis compose submit --run <run-id> --submission workflow-proposals.json --json
   ariadne metis compose continue --run <run-id> --json
   ```
2. **S08 Comparative Trials**:
   ```bash
   ariadne metis compose prepare --run <run-id> --stage S08 --json
   ariadne metis compose submit --run <run-id> --submission trial-plans.json --json
   # Execute candidate workflows across profiles; submit receipts:
   ariadne metis compose submit --run <run-id> --submission trial-receipts.json --json
   ariadne metis compose continue --run <run-id> --json
   ```

---

### S09: Workflow Selection and Ariadne's Thread v3
Stage S09 selects the canonical Thread v3 under strict Pareto rules:
* **Strict Pareto Dominance:** If one candidate strictly dominates across all evaluated profiles (coverage, execution success, latency), emit `select_default`:
  ```json
  {
    "run_id": "<run-id>",
    "stage": "S09",
    "submission_id": "sub-s09-selection",
    "payload": {
      "action": "select_default",
      "selected_candidate_id": "candidate-pareto-optimal",
      "per_profile_rationales": {
        "fast_path": "Achieved 100% pass rate with lowest tool latency (210ms)",
        "comprehensive": "Full coverage of B1-B9 atoms with zero contract regressions"
      },
      "source_contributions": {
        "fmk:corpus-alpha": ["atom-01", "atom-02"],
        "fmk:corpus-beta": ["atom-03"]
      },
      "retained_alternatives": ["candidate-fallback-sublinear"]
    }
  }
  ```
* **HITL Escalation:** If an active Pareto frontier exists (two candidates present conflicting trade-offs):
  1. Submit `request_product_decision`:
     ```json
     {
       "run_id": "<run-id>",
       "stage": "S09",
       "submission_id": "sub-s09-decision",
       "payload": {
         "action": "request_product_decision",
         "decision_key": "thread-selection",
         "question": "Which workflow topology should be selected as the canonical Thread v3?",
         "context": "Candidate A provides 100% atom coverage; Candidate B reduces execution time by 40%.",
         "options": [
           { "id": "candidate-a", "description": "High-fidelity comprehensive workflow" },
           { "id": "candidate-b", "description": "Low-latency stream workflow" }
         ]
       }
     }
     ```
  2. Stop and present the choice to the human using an `ask-format` block.
  3. Upon human selection, resume with `select_default` binding the selected candidate.

Advance coordinator:
```bash
ariadne metis compose continue --run <run-id> --json
```

---

### S10: Navigation Candidate Compilation
Compile the candidate projection into an isolated directory:
```bash
ariadne metis nav candidate compile \
  --run <run-id> \
  --workspace-root . \
  --overlay-id <overlay-id> \
  --out /tmp/golden-candidate \
  --json
```
Verify candidate projection before sealing:
```bash
MANIFEST="/tmp/golden-candidate/.ariadne/metis/navigation/generation-manifest.json"
ariadne metis nav open --candidate-manifest "$MANIFEST" --json
ariadne metis nav catalog --candidate-manifest "$MANIFEST" --json
ariadne metis nav route --candidate-manifest "$MANIFEST" --task task.json --json
```

---

### S11: Generation Seal
1. **Configure S11 Approval Policy**:
   Because `compose` has no dedicated CLI policy subcommand, run a node snippet importing `updateCompositionApprovalPolicy` (`src/metis/composition/coordinator.ts`):
   ```ts
   import { FileAnalysisArtifactStore } from "./dist/metis/composition/store.js";
   import { updateCompositionApprovalPolicy, getCompositionStatus } from "./dist/metis/composition/coordinator.js";

   const store = new FileAnalysisArtifactStore(".ariadne/metis/composition");
   const status = await getCompositionStatus("<run-id>", store);
   await updateCompositionApprovalPolicy(
     "<run-id>",
     {
       schema_version: "1.0.0",
       policy_version: "mandatory-live-evidence-1",
       trusted_hosts: ["ariadne-runner-host"],
       required_evidence_provenance: ["live_host_execution"],
       allow_surrogate_replay: false,
       allow_untrusted_self_report: false,
     },
     store,
     { expected_run_revision: status.run_revision }
   );
   ```
2. **Execute Seal Command**:
   Prepare `seal-input.json` containing `run_id`, `candidate_manifest`, `snapshot_root`, `generation_root`, `host_pilot`, `completion_evidence`, and `passthrough_skill_slugs`.
   ```bash
   ariadne metis compose seal --input seal-input.json --storage-root .ariadne/metis --json
   ```
   Extract `generation_id` (`generation:<64-hex-digest>`).

---

### S12: Atomic Workspace Activation
Activate the sealed generation into the live workspace:
```bash
ariadne metis compose activate \
  --generation <generation-id> \
  --generation-root .ariadne/metis/generations \
  --workspace-root . \
  --expected-active none \
  --git-policy not-required \
  --storage-root .ariadne/metis \
  --json
```

*Key Activation Invariants:*
* **Symlink Indirection:** Activation creates an immutable view at `.ariadne-activation/views/<activation-id>` and swaps a single symlink `.ariadne-activation/active-view`. `.agents/skills` is symlinked to `../.ariadne-activation/active-view/namespace/skills`. No mass file copying occurs.
* **`--git-policy not-required`:** Skips git subprocesses and ref-recording, avoiding 9p filesystem hangs.
* **Concurrency:** Use `--expected-active none` for initial bootstrap; use `--expected-active <current-generation-id>` for updates.

---

## 4. Post-Activation Verification and Routing

1. **Verify Workspace Skills Inventory**:
   ```bash
   ariadne metis nav inventory --workspace-root . --json
   ```
2. **Verify Route via Active Generation**:
   ```bash
   ariadne metis nav open --generation <generation-id> --json
   ariadne metis nav catalog --generation <generation-id> --json
   ariadne metis nav route --generation <generation-id> --task task.json --json
   ```
3. **Verify Coordinator Completion Status**:
   ```bash
   ariadne metis compose status --run <run-id> --json
   ```
   Confirm `approval_state === "approved"` and R01–R08 report `satisfied: true`.

---

## 5. Structural `WorkSubmission` Skeletons

### Pre-Submission Pre-Flight Checklist
Before calling `ariadne metis compose submit`, always verify:
1. Top-level fields: `run_id`, `stage`, `submission_id`, and `payload` are present and non-empty.
2. Invariants: Stage matches the active `compose prepare` stage; no scalar ranking without empirical rationale.
3. Payload JSON: Passes schema validation against `tests/metis/composition-*.test.ts`.

### S01 Atomization Skeleton
```json
{
  "run_id": "<run-id>",
  "stage": "S01",
  "submission_id": "sub-s01-atomization",
  "payload": {
    "atoms": [
      {
        "id": "atom-alpha-01",
        "basis": "B1",
        "name": "State Management Primitive",
        "description": "Deterministic local state transitions without side effects",
        "formal_spec": {
          "inputs": ["Action", "State"],
          "outputs": ["State"],
          "invariants": ["Purity", "Determinism"]
        }
      }
    ]
  }
}
```

### S02 Basis Audit Skeleton
```json
{
  "run_id": "<run-id>",
  "stage": "S02",
  "submission_id": "sub-s02-audit",
  "payload": {
    "basis_audit": {
      "independent": true,
      "proofs": [
        {
          "pair": ["B1", "B2"],
          "orthogonal": true,
          "distinction_rationale": "B1 governs state transforms; B2 governs environmental I/O"
        }
      ]
    }
  }
}
```

### S03 Semantic Core Relations Skeleton
```json
{
  "run_id": "<run-id>",
  "stage": "S03",
  "submission_id": "sub-s03-relations",
  "payload": {
    "relations": [
      {
        "source_atom": "atom-alpha-01",
        "target_atom": "atom-beta-01",
        "relation_type": "isomorphic",
        "confidence": 0.98
      }
    ],
    "shared_core": [
      {
        "core_id": "core-state-transform",
        "abstract_concept": "State Reduction",
        "unified_spec": { "type": "reducer" }
      }
    ]
  }
}
```

### S04 Composition Plan Skeleton
```json
{
  "run_id": "<run-id>",
  "stage": "S04",
  "submission_id": "sub-s04-plan",
  "payload": {
    "composition_plan": {
      "bundles": [
        {
          "bundle_id": "bundle-core",
          "included_atoms": ["atom-alpha-01", "atom-beta-01"],
          "projection_target": "micro-skill"
        }
      ],
      "mappings": [
        { "source_id": "fmk:corpus-alpha", "bundle_id": "bundle-core" }
      ]
    }
  }
}
```

### S07 Workflow Proposals Skeleton
```json
{
  "run_id": "<run-id>",
  "stage": "S07",
  "submission_id": "sub-s07-proposals",
  "payload": {
    "candidates": [
      {
        "candidate_id": "candidate-stream-parallel",
        "description": "High-throughput concurrent pipeline workflow",
        "topology": {
          "entry_node": "node-ingest",
          "nodes": [
            { "id": "node-ingest", "bundle_ref": "bundle-core", "operation": "parse" },
            { "id": "node-eval", "bundle_ref": "bundle-core", "operation": "evaluate" }
          ],
          "edges": [
            { "from": "node-ingest", "to": "node-eval", "channel": "events" }
          ]
        },
        "profile_targets": ["throughput", "low_latency"]
      }
    ]
  }
}
```

### S08 Comparative Trial Plans & Receipts Skeleton
```json
{
  "run_id": "<run-id>",
  "stage": "S08",
  "submission_id": "sub-s08-trials",
  "payload": {
    "trial_plans": [
      {
        "plan_id": "trial-plan-latency",
        "track": "candidate-trials",
        "candidate_id": "candidate-stream-parallel",
        "tasks": [
          { "task_id": "task-01", "name": "500-event stress stream", "timeout_ms": 15000 }
        ]
      }
    ],
    "trial_receipts": [
      {
        "plan_id": "trial-plan-latency",
        "track": "candidate-trials",
        "candidate_id": "candidate-stream-parallel",
        "executions": [
          {
            "task_id": "task-01",
            "exit_status": { "code": 0 },
            "duration_ms": 320,
            "evidence_provenance": "live_host_execution",
            "failures": []
          }
        ]
      }
    ]
  }
}
```

### S09 Workflow Selection Skeletons

#### S09 Autonomous Pareto Selection (`select_default`)
```json
{
  "run_id": "<run-id>",
  "stage": "S09",
  "submission_id": "sub-s09-selection",
  "payload": {
    "action": "select_default",
    "selected_candidate_id": "candidate-stream-parallel",
    "per_profile_rationales": {
      "fast_path": "Achieved 100% pass rate with lowest tool latency (320ms)",
      "comprehensive": "Full coverage of B1-B9 atoms with zero contract regressions"
    },
    "source_contributions": {
      "fmk:corpus-alpha": ["atom-alpha-01"],
      "fmk:corpus-beta": ["atom-beta-01"]
    },
    "retained_alternatives": ["candidate-serial-fallback"]
  }
}
```

#### S09 Human-in-the-Loop Escalation (`request_product_decision`)
```json
{
  "run_id": "<run-id>",
  "stage": "S09",
  "submission_id": "sub-s09-decision",
  "payload": {
    "action": "request_product_decision",
    "decision_key": "thread-selection",
    "question": "Which workflow topology should be selected as the canonical Thread v3?",
    "context": "Candidate A provides 100% atom coverage; Candidate B reduces execution time by 40%.",
    "options": [
      { "id": "candidate-a", "description": "High-fidelity comprehensive workflow" },
      { "id": "candidate-b", "description": "Low-latency stream workflow" }
    ]
  }
}
```

### S11 Seal Input Skeleton (`seal-input.json`)
```json
{
  "run_id": "<run-id>",
  "candidate_manifest": "/tmp/golden-candidate/.ariadne/metis/navigation/generation-manifest.json",
  "snapshot_root": ".ariadne/metis/snapshots",
  "generation_root": ".ariadne/metis/generations",
  "host_pilot": {
    "plan": { "track": "host-pilot", "plan_digest": "<digest>" },
    "host_config": {
      "host_id": "ariadne-runner-host",
      "model": "local",
      "provider": "host",
      "configuration": {}
    },
    "execution": {
      "track": "host-pilot",
      "evidence_provenance": "live_host_execution",
      "exit_status": { "code": 0 },
      "failures": []
    },
    "protocol_evidence_ref": "<64-hex-cas-digest>"
  },
  "completion_evidence": {
    "schema_version": "1.0.0",
    "evidence_kind": "preseal-lifecycle-completion",
    "run_id": "<run-id>",
    "run_revision": "rev-05",
    "source_revision_vector": [],
    "accepted_roots": {},
    "candidate_artifact_root": "<digest>",
    "approval_policy_ref": "<policy-digest>",
    "report": {
      "run_complete": false,
      "approval_state": "unapproved",
      "activation_state": "inactive",
      "requirements": {
        "R01": { "satisfied": true, "missing_obligations": [] },
        "R02": { "satisfied": true, "missing_obligations": [] },
        "R03": { "satisfied": true, "missing_obligations": [] },
        "R04": { "satisfied": true, "missing_obligations": [] },
        "R05": { "satisfied": true, "missing_obligations": [] },
        "R06": { "satisfied": true, "missing_obligations": [] },
        "R07": { "satisfied": true, "missing_obligations": [] },
        "R08": { "satisfied": true, "missing_obligations": [] },
        "R09": { "satisfied": false, "missing_obligations": ["seal"] },
        "R10": { "satisfied": false, "missing_obligations": ["activate"] }
      }
    }
  },
  "passthrough_skill_slugs": []
}
```

---

## 6. Ground-Truth Test References

When diagnosing validation rejections or inspecting variant shapes, refer to these authoritative test suites:
* Atomization & Basis Audit: `tests/metis/composition-atomization.test.ts`, `tests/metis/composition-basis-audit.test.ts`
* Shared Core & Modal Plans: `tests/metis/composition-shared-core.test.ts`, `tests/metis/composition-modal-plans.test.ts`
* Source Fidelity & Trial Receipts: `tests/metis/composition-source-fidelity.test.ts`, `tests/metis/composition-trial-receipts.test.ts`
* Command Closures & Rebase: `tests/metis/composition-command-closures.test.ts`, `tests/metis/composition-direct-conflict-rebase.test.ts`
* Activation & Generation Cache: `tests/metis/generation-activation-cache.test.ts`, `tests/metis/generation-activation-rollback.test.ts`
* Canonical Metis CLI Reference: `docs/metis-cli.md`
