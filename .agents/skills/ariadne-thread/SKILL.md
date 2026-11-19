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
    S10 --> S11["S11: Generation Seal (compose policy -> compose seal)"]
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
   Submission kinds: `workflow-proposals` with `verdicts.candidates` (plus optional `verdicts.no_alternative_review`), `workflow-trial-plans` with `verdicts.trial_plans`, and `workflow-trial-receipts` with `verdicts.trial_receipts`. Always use the `request_id` and `run_revision` from the current request.

---

### S09: Workflow Selection and Ariadne's Thread v3
Stage S09 selects the canonical Thread v3 under strict Pareto rules:
* **Strict Pareto Dominance:** If one candidate strictly dominates across all evaluated profiles (coverage, execution success, latency), emit `select_default`:
  ```json
  {
    "request_id": "<request_id from compose show>",
    "run_id": "<run-id>",
    "run_revision": "<run_revision from compose status>",
    "kind": "workflow-selection",
    "submitter_id": "agent:ariadne",
    "verdicts": {
      "selection": {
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
    },
    "rationale": "Strict Pareto dominance across every evaluated profile.",
    "evidence_refs": ["<S08 comparison root>"]
  }
  ```
* **HITL Escalation:** If an active Pareto frontier exists (two candidates present conflicting trade-offs):
  1. Submit `request_product_decision`:
     ```json
     {
       "request_id": "<request_id from compose show>",
       "run_id": "<run-id>",
       "run_revision": "<run_revision from compose status>",
       "kind": "workflow-selection",
       "submitter_id": "agent:ariadne",
       "verdicts": {
         "selection": {
           "action": "request_product_decision",
           "decision_key": "thread-selection",
           "question": "Which workflow topology should be selected as the canonical Thread v3?",
           "context": "Candidate A provides 100% atom coverage; Candidate B reduces execution time by 40%.",
           "options": [
             { "id": "candidate-a", "description": "High-fidelity comprehensive workflow" },
             { "id": "candidate-b", "description": "Low-latency stream workflow" }
           ]
         }
       },
       "rationale": "The Pareto frontier has no strictly dominant candidate.",
       "evidence_refs": ["<S08 comparison root>"]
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
1. **Pin the S11 Approval Policy**:
   Read the current revision from `compose status`, then write `approval-policy.json` and pin it with the CLI:
   ```json
   {
     "schema_version": "1.0.0",
     "policy_version": "mandatory-live-evidence-1",
     "trusted_hosts": ["ariadne-runner-host"],
     "required_evidence_provenance": ["live_host_execution"],
     "allow_surrogate_replay": false,
     "allow_untrusted_self_report": false
   }
   ```
   ```bash
   ariadne metis compose policy \
     --run <run-id> \
     --policy approval-policy.json \
     --expected-revision <run-revision> \
     --storage-root .ariadne/metis \
     --json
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
* **Symlink Indirection:** Activation creates an immutable view at `.ariadne-activation/views/<activation-id>` and swaps a single symlink `.ariadne-activation/active-view`. `.agents/skills` resolves to the active view's `namespace/skills` directory. No mass file copying occurs.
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

## 5. `WorkSubmission` and Seal Inputs

### Submission envelope
Every `compose submit` file is a typed `WorkSubmission`. It is not a `{ stage, payload }` wrapper:

```json
{
  "request_id": "<request_id from compose show>",
  "run_id": "<run-id>",
  "run_revision": "<run_revision from compose status>",
  "kind": "<request.kind>",
  "submitter_id": "agent:<name>",
  "verdicts": {
    "<scope key>": "<verdict object for this stage>"
  },
  "rationale": "Why the evidence supports every verdict",
  "uncertainty": "Optional: what remains unresolved",
  "evidence_refs": ["<source span, receipt, or CAS ref>"]
}
```

Rules:
- `request_id` must equal the current `compose show` request; re-read it after every `compose continue`.
- `run_revision` must equal the current `compose status` revision; a stale revision is rejected.
- `verdicts` keys are exactly the request's `scope` entries (skill IDs, atom refs, relation keys, candidate IDs, and so on). Do not invent or drop keys.
- `kind` is one of `atomization`, `basis-audit`, `relations`, `shared-core`, `composition`, `workflow-proposals`, `workflow-trial-plans`, `workflow-trial-receipts`, `workflow-selection`.
- Do not send `stage`, `submission_id`, or `payload`; they are not part of the schema.
- The exact verdict schema for each stage lives in the corresponding module and in the ground-truth tests listed in section 6.

### S01 atomization example

```json
{
  "request_id": "<request_id from compose show>",
  "run_id": "<run-id>",
  "run_revision": "<run_revision from compose status>",
  "kind": "atomization",
  "submitter_id": "agent:ariadne",
  "verdicts": {
    "skill:fmk:corpus-alpha:tdd": {
      "skill_id": "skill:fmk:corpus-alpha:tdd",
      "atoms": [
        {
          "ref": "atom:fmk:corpus-alpha:tdd:core",
          "dimension": "Contracts",
          "normative_statement": "A failing test must precede implementation code.",
          "spans": [{
            "source_ref": "fmk:corpus-alpha@<sha>",
            "path": "skills/tdd/SKILL.md",
            "file_hash": "<file-hash>",
            "byte_range": [0, 42]
          }],
          "origin": "source"
        }
      ],
      "obligations": [
        {
          "ref": "ob:fmk:corpus-alpha:tdd:req_01",
          "skill_membership": "skill:fmk:corpus-alpha:tdd",
          "normative_statement": "Never write implementation before a red test.",
          "strength": "mandatory",
          "spans": [{
            "source_ref": "fmk:corpus-alpha@<sha>",
            "path": "skills/tdd/SKILL.md",
            "file_hash": "<file-hash>",
            "byte_range": [0, 42]
          }]
        }
      ],
      "relationships": []
    }
  },
  "rationale": "Each skill is represented by its operational contract and mandatory invariant.",
  "evidence_refs": ["chunk:<file-hash>"]
}
```

If the S01 request also contains `source_unit:*` scope keys (commands, rules, support assets, configs), submit one `SourceUnitAtomizationVerdict` per key: `source_unit_ref`, `source_unit_sha256` from the evidence chunk, plus `atoms`, `obligations`, `relationships`, and a `rationale` of at least 15 characters. Use the unit's exact `path` and `sha256` in every span.

### S02 basis-audit example

```json
{
  "request_id": "<request_id from compose show>",
  "run_id": "<run-id>",
  "run_revision": "<run_revision from compose status>",
  "kind": "basis-audit",
  "submitter_id": "agent:ariadne",
  "verdicts": {
    "<atom ref>": {
      "atom_ref": "<atom ref>",
      "atomicity_judgment": "accepted",
      "responsibility_rationale": "The atom names one operational responsibility, not a category label.",
      "removal_witness": "Removing it deletes the only pre-implementation test obligation.",
      "within_source_independence": { "is_independent": true }
    }
  },
  "rationale": "Every atom has a distinct responsibility and a removal witness.",
  "evidence_refs": ["<source span>"]
}
```

### S03–S09
Use the prepared request's `scope` and `expected_schema`; the Zod schema and accepted examples are the source of truth:

- S03 relations and shared core: `src/metis/composition/relations.ts`, `src/metis/composition/shared-core.ts`
- S04 composition plan: `src/metis/composition/composition-plan.ts`
- S07 workflow proposals: `src/metis/composition/workflow-proposals.ts`
- S08 trial plans and receipts: `src/metis/composition/trial-receipts.ts`
- S09 selection: `src/metis/composition/workflow-selection.ts`

### S11 seal input (`seal-input.json`)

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
    "run_revision": "<current run revision>",
    "source_revision_vector": [],
    "accepted_roots": {},
    "candidate_artifact_root": "<digest>",
    "approval_policy_ref": "<policy-digest from compose policy>",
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

`completion_evidence` must match the current `compose status` completion report exactly; do not hand-edit it into a stale state. Take the report from `compose status --json` and wrap it with the required evidence fields.

---

## 6. Ground-Truth Test References

When diagnosing validation rejections or inspecting variant shapes, refer to these authoritative test suites:
* Atomization & Basis Audit: `tests/metis/composition-atomization.test.ts`, `tests/metis/composition-basis-audit.test.ts`
* Shared Core & Modal Plans: `tests/metis/composition-shared-core.test.ts`, `tests/metis/composition-modal-plans.test.ts`
* Source Fidelity & Trial Receipts: `tests/metis/composition-source-fidelity.test.ts`, `tests/metis/composition-trial-receipts.test.ts`
* Command Closures & Rebase: `tests/metis/composition-command-closures.test.ts`, `tests/metis/composition-direct-conflict-rebase.test.ts`
* Activation & Generation Cache: `tests/metis/generation-activation-cache.test.ts`, `tests/metis/generation-activation-rollback.test.ts`
* Canonical Metis CLI Reference: `docs/metis-cli.md`
