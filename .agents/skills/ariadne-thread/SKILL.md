---
name: ariadne-thread
description: "Use when multiple skill groups, agent corpora, or third-party harnesses must be assimilated, composed, and projected into a single canonical Ariadne's Thread (Golden Path). Drives deterministic Metis coordinator stages S00–S12 with external semantic judgments, trial verification, and generation sealing. Requires the `ariadne-reasoning` CLI."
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
* **Strict Pareto Dominance:** If one candidate strictly dominates across all evaluated profiles, emit
  `select_default`. Copy the complete S09 default submission from section 5; the selection object
  uses `default_candidate_id`, `profile_rationales`, `source_contributions` (with `practice_ids` and
  `rationale`), and `alternative_rationales`.
* **HITL Escalation:** If an active Pareto frontier exists (two candidates present conflicting
  trade-offs):
  1. Submit `request_product_decision` using the second S09 example in section 5. The
     `product_decision` object carries `question`, `context`, and at least two `options`.
  2. Stop and present the choice to the human using an `ask-format` block.
  3. Upon human selection, resume with `select_default` and set `supersedes` to the prior pending
     submission ref.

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
- `verdicts` covers the request's `scope` exactly: S01/S02 use one key per scope entry; S03 relations use `block:<key>` (with `cell_keys`) or `cell:<atom-a>::<atom-b>`; S03 shared core uses `classes`; S04 uses `bundle_specs`, `modes`, `source_realizations`, `practice_dispositions`, and `conflict_resolutions`; S07 uses `candidates`; S08 plans use `trial_plans`; S08 receipts use `trial_receipts`; S09 uses `selection`. Do not invent or drop keys.
- `kind` is one of `atomization`, `basis-audit`, `relations`, `shared-core`, `composition`, `workflow-proposals`, `workflow-trial-plans`, `workflow-trial-receipts`, `workflow-selection`.
- Do not send `stage`, `submission_id`, or `payload`; they are not part of the schema.
- The stage examples below are the copy-pastable contract; their verdict keys and fields are checked against the coordinator modules in `tests/metis/composition-submission-examples.test.ts`.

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

### S03 relations

`compose prepare --stage S03` produces a relation scope of `cell:<atom-a>::<atom-b>` keys. Discharge
the whole scope with one block verdict (or one `cell:<atom-a>::<atom-b>` verdict per cell). A block
key is not itself a scope key; it covers the cells listed in `cell_keys`.

<!-- metis-example: S03-relations -->
```json
{
  "request_id": "<request_id from compose show>",
  "run_id": "<run-id>",
  "run_revision": "<run_revision from compose status>",
  "kind": "relations",
  "submitter_id": "agent:ariadne",
  "verdicts": {
    "block:all": {
      "block_key": "block:all",
      "cell_keys": ["<cell key from compose show>"],
      "relation": "INDEPENDENT",
      "rationale": "The two atoms own distinct responsibilities, so neither constrains the other."
    }
  },
  "rationale": "Every pending relation cell is discharged by this block verdict.",
  "evidence_refs": ["<S03 scope root from compose status>"]
}
```

`relation` is one of `IDENTICAL`, `EXTENSION`, `CROSS_MODE`, `INDEPENDENT`, `CONFLICT`.
`rationale` must be at least 15 characters. Use `supersedes` with an exact accepted verdict
reference when replacing a prior verdict.

### S03 shared core

After every relation cell is resolved, submit the shared core. `classes` may be empty when no
cross-source atoms are identical; unassigned atoms then become `source_only` or `conflict`
automatically. A non-empty class must name at least two real atom refs, and `exemplar_ref` must be
one of its members.

<!-- metis-example: S03-shared-core -->
```json
{
  "request_id": "<request_id from compose show>",
  "run_id": "<run-id>",
  "run_revision": "<run_revision from compose status>",
  "kind": "shared-core",
  "submitter_id": "agent:ariadne",
  "verdicts": {
    "classes": {
      "class:<shared-class-slug>": {
        "members": ["<atom ref A>", "<atom ref B>"],
        "exemplar_ref": "<atom ref A>",
        "exemplar_rationale": "The first atom states the contract without naming a tool-specific workflow.",
        "disposition_map": {
          "<atom ref A>": "IDENTICAL",
          "<atom ref B>": "IDENTICAL"
        }
      }
    },
    "domain_separations": []
  },
  "rationale": "Identical atoms share one canonical definition; every other atom stays source-only.",
  "evidence_refs": ["<S03 accumulated relations root from compose status>"]
}
```

Dispositions are `IDENTICAL`, `EXTENSION`, or `ALTERNATIVE_MODE`. An `EXTENSION` member also needs
`residuals.<atom-ref>.delta_statement`. Use `"classes": {}` when the accepted relations contain no
identical or alternative-mode atoms.

### S04 composition plan

The S04 request's `scope` is the accepted shared-class keys. Submit the plan under the five
verdict keys the coordinator reads: `bundle_specs`, `modes`, `source_realizations`,
`practice_dispositions`, and `conflict_resolutions`. A single `plan` key containing those five
fields is also accepted.

<!-- metis-example: S04-composition-plan -->
```json
{
  "request_id": "<request_id from compose show>",
  "run_id": "<run-id>",
  "run_revision": "<run_revision from compose status>",
  "kind": "composition",
  "submitter_id": "agent:ariadne",
  "verdicts": {
    "bundle_specs": {
      "bundle:<bundle-slug>": {
        "bundle_ref": "bundle:<bundle-slug>",
        "single_responsibility_claim": "Owns one coherent execution contract for the composed workflow.",
        "entry_operation": "executeContract",
        "atom_instance_refs": ["<atom ref>"],
        "typed_contracts": {
          "inputs": { "task": "string" },
          "outputs": { "result": "string" }
        },
        "capability_metadata": {
          "task_type": "contract-execution",
          "description": "Runs the accepted bundle contract.",
          "supported_tools": ["file_read"]
        },
        "runtime_requirements": {
          "target_profiles": ["portable"],
          "required_bins": ["node"]
        },
        "dependencies": [],
        "asset_refs": []
      }
    },
    "modes": {
      "mode:<mode-slug>": {
        "mode_ref": "mode:<mode-slug>",
        "mode_name": "standard",
        "typed_parameters": {},
        "predicate": { "kind": "constant", "value": true },
        "body": "Execute the standard contract path and report deterministic results.",
        "is_default": true
      }
    },
    "source_realizations": {
      "<skill id>": {
        "source_skill_id": "<skill id>",
        "ordered_bundle_instances": [
          {
            "bundle_ref": "bundle:<bundle-slug>",
            "mode_bindings": { "mode": "standard" },
            "parameters": { "timeout_ms": 10000 }
          }
        ],
        "mode_bindings": { "active_mode": "standard" },
        "delta_refs": [],
        "context_mappings": { "env": "context.env" },
        "target_profile": "portable",
        "covered_obligations": ["<obligation ref>"]
      }
    },
    "practice_dispositions": {
      "<practice key>": {
        "action": "compose",
        "rationale": "Composed into a single-responsibility bundle without dropping the source invariant."
      }
    },
    "conflict_resolutions": {
      "<conflict atom ref>": {
        "conflict_cell_refs": ["<cell:atom-a::atom-b from S03>"],
        "resolution": "precedence",
        "rationale": "The external reviewer selected this atom because it preserves the stated hard invariant.",
        "uncertainty": "Optional: what remains unresolved",
        "evidence_refs": ["<submitted evidence ref>"],
        "winning_atom_ref": "<conflict atom ref>"
      }
    }
  },
  "rationale": "Every accepted atom has one home and every mandatory obligation is covered.",
  "evidence_refs": ["<S03 accepted core root from compose status>"]
}
```

Repeat `source_realizations` for **every** skill in the S01 IR and list every mandatory obligation
in `covered_obligations`; a missing realization or obligation is rejected. Each bundle dependency
must resolve to another declared `bundle_ref` and the dependency graph must be acyclic. Each mode
body and `predicate` is required.

`conflict_resolutions` carries exactly one entry per atom that S03 dispositioned as `conflict`.
Each entry lists every accepted S03 `CONFLICT` cell involving that atom, a `resolution` of
`alternative_mode`, `precedence`, `union`, `exclude`, or `needs_evidence`, a rationale, at least
one submitted evidence ref, and the winning atom or mode where applicable. `needs_evidence` and a
missing entry block S04 acceptance and S05 compilation; the run stays resumable. An optional
`deterministic_policy_ref` may cite a compose-request `hard_invariants` entry, but never supplies
the judgment.

### S07 workflow proposals

The S07 request has one scope key per accepted bundle. Submit whole workflow graphs under
`candidates`; when only one candidate is viable, add a distinct `no_alternative_review` with a
rationale of at least 20 characters.

<!-- metis-example: S07-workflow-proposals -->
```json
{
  "request_id": "<request_id from compose show>",
  "run_id": "<run-id>",
  "run_revision": "<run_revision from compose status>",
  "kind": "workflow-proposals",
  "submitter_id": "agent:ariadne",
  "verdicts": {
    "candidates": [
      {
        "candidate_id": "candidate:<candidate-slug>",
        "name": "Contract-first delivery",
        "description": "Discover the task, then execute one accepted bundle contract.",
        "entry_phase_id": "phase:discover",
        "terminal_phase_ids": ["phase:implement"],
        "phases": [
          {
            "phase_id": "phase:discover",
            "name": "Discover",
            "description": "Read the task and establish the working context.",
            "active_bundle_ref": "<accepted bundle ref from S05>",
            "evidentiary_rung": 1,
            "input_pointers": ["TASK_PROMPT"],
            "output_pointers": ["PLAN_POINTER"]
          },
          {
            "phase_id": "phase:implement",
            "name": "Implement",
            "description": "Execute the planned contract and report evidence.",
            "active_bundle_ref": "<accepted bundle ref from S05>",
            "evidentiary_rung": 2,
            "input_pointers": ["TASK_PROMPT", "PLAN_POINTER"],
            "output_pointers": ["DIFF_RANGE"]
          }
        ],
        "transitions": [
          {
            "from_phase": "phase:discover",
            "target_phase": "phase:implement",
            "condition": "ON_SUCCESS",
            "required_output_pointers": ["PLAN_POINTER"]
          }
        ],
        "bypasses": [],
        "recovery_loops": [],
        "practice_accounting": {
          "<practice id>": {
            "source_practice_id": "<practice id>",
            "source_framework": "<framework id>",
            "disposition": "retained",
            "rationale": "The practice remains an explicit phase obligation.",
            "source_contribution_refs": ["<source contribution ref>"]
          }
        },
        "edit_plan": {
          "added_phases": [],
          "split_phases": [],
          "combined_phases": [],
          "removed_phases": [],
          "reordered_phases": []
        }
      }
    ],
    "no_alternative_review": {
      "reviewer_id": "agent:independent-reviewer",
      "rationale": "Only one structurally sound graph exists for this accepted bundle set."
    }
  },
  "rationale": "The graph is reachable, terminal-bounded, and accounts for every source practice.",
  "evidence_refs": ["<S06 accepted fidelity root from compose status>", "<accepted bundle set root from S05>"]
}
```

`candidate_id` values must be unique, and two candidates must differ materially in topology,
guards, gates, context, recovery, or practice disposition. See `workflow-proposals.ts` for the
complete phase, transition, bypass, recovery, and accounting rules.

### S08 trial plans

The S08 planning request lists one `candidate::baseline` pair key per required comparison. Submit a
frozen plan for each pair under `trial_plans`. Plans must share the same task, host, rubric, seed,
iteration, threshold, dimension, and stopping-rule schedule so the comparison is comparable.

<!-- metis-example: S08-trial-plans -->
```json
{
  "request_id": "<request_id from compose show>",
  "run_id": "<run-id>",
  "run_revision": "<run_revision from compose status>",
  "kind": "workflow-trial-plans",
  "submitter_id": "agent:ariadne",
  "verdicts": {
    "trial_plans": [
      {
        "track": "universal-quality",
        "claim_refs": ["clm:universal-workflow-quality"],
        "candidate_artifact_set_ref": {
          "kind": "WorkflowCandidateArtifact",
          "id": "<candidate id>",
          "revision": "<64-hex candidate artifact digest>"
        },
        "baseline_artifact_set_ref": {
          "kind": "OriginalFrameworkArchiveBaseline",
          "id": "<baseline framework id>",
          "revision": "<64-hex baseline digest>"
        },
        "tasks": [
          {
            "task_id": "<profile task id>",
            "task_digest": "<64-hex task digest>",
            "fixture_digest": "<64-hex fixture digest>",
            "checker_digest": "<64-hex checker digest>",
            "rubric_digest": "<64-hex rubric digest>"
          }
        ],
        "applicability": [
          {
            "subject_ref": {
              "kind": "WorkflowCandidateArtifact",
              "id": "<candidate id>",
              "revision": "<64-hex candidate artifact digest>"
            },
            "applicable": true,
            "rationale": "The candidate targets this task profile."
          },
          {
            "subject_ref": {
              "kind": "OriginalFrameworkArchiveBaseline",
              "id": "<baseline framework id>",
              "revision": "<64-hex baseline digest>"
            },
            "applicable": true,
            "rationale": "The pinned original archive supports this task profile."
          }
        ],
        "hard_constraints": ["no_contract_regression"],
        "host_config_digest": "<64-hex host config digest>",
        "host_config": {
          "host_id": "ariadne-runner-host",
          "model": "local",
          "provider": "host",
          "configuration": {}
        },
        "seed_schedule": [1, 2],
        "iteration_schedule": [1, 2],
        "metrics_thresholds": {
          "task_correctness": { "min": 0.9, "unit": "ratio" },
          "compatibility": { "min": 0.9, "unit": "ratio" },
          "resource_use": { "max": 5000, "unit": "ms" }
        },
        "confidence_stopping_rule": {
          "rule_name": "two-of-four-matched-samples",
          "min_samples": 2,
          "max_samples": 4,
          "target_precision": 0.95
        },
        "quality_dimensions": [
          { "dimension_id": "task_correctness", "source": "metric", "key": "task_correctness", "unit": "ratio", "direction": "higher_is_better", "non_compensatory": true },
          { "dimension_id": "task_adequacy", "source": "qualitative", "key": "task_adequacy", "direction": "higher_is_better", "non_compensatory": false },
          { "dimension_id": "instruction_gate_compliance", "source": "qualitative", "key": "instruction_gate_compliance", "direction": "higher_is_better", "non_compensatory": true },
          { "dimension_id": "compatibility", "source": "metric", "key": "compatibility", "unit": "ratio", "direction": "higher_is_better", "non_compensatory": false },
          { "dimension_id": "resource_use", "source": "metric", "key": "resource_use", "unit": "ms", "direction": "lower_is_better", "non_compensatory": false },
          { "dimension_id": "transition_burden", "source": "qualitative", "key": "transition_burden", "direction": "lower_is_better", "non_compensatory": false }
        ],
        "comparison_policy_version": "pareto-1"
      }
    ]
  },
  "rationale": "Every candidate-by-baseline pair is preregistered against the same frozen protocol.",
  "evidence_refs": ["<S07 candidate set root from compose status>", "<S06 fidelity root from compose status>"]
}
```

`host_config_digest` must equal the canonical `HostConfig` digest; compute it with
`computeHostConfigDigest` rather than copying a stale value. All six `quality_dimensions` are
required: `task_correctness` and `instruction_gate_compliance` are non-compensatory.

### S08 trial receipts

Submit live host executions and independent qualitative judgments under `trial_receipts`. The
request's scope lists the remaining trial IDs; include one execution and one qualitative receipt per
listed trial.

<!-- metis-example: S08-trial-receipts -->
```json
{
  "request_id": "<request_id from compose show>",
  "run_id": "<run-id>",
  "run_revision": "<run_revision from compose status>",
  "kind": "workflow-trial-receipts",
  "submitter_id": "agent:ariadne",
  "verdicts": {
    "trial_receipts": {
      "executions": [
        {
          "schema_version": "2.0.0",
          "receipt_id": "receipt-exec-001",
          "trial_id": "<trial id from compose show>",
          "plan_digest": "<64-hex plan digest>",
          "track": "universal-quality",
          "subject_ref": {
            "kind": "WorkflowCandidateArtifact",
            "id": "<candidate id>",
            "revision": "<64-hex candidate artifact digest>"
          },
          "host_identity": {
            "host_id": "ariadne-runner-host",
            "trust_boundary": "verified_host"
          },
          "loaded_definitions": [
            {
              "ref": {
                "kind": "WorkflowCandidateArtifact",
                "id": "<candidate id>",
                "revision": "<64-hex candidate artifact digest>"
              },
              "definition_id": "<definition id>",
              "digest": "<64-hex definition digest>"
            }
          ],
          "environment": {
            "runtime": "node-22",
            "platform": "linux-x64",
            "env_fingerprint": "<environment fingerprint>"
          },
          "run_handle": "<host run handle>",
          "execution_timestamp": "2026-01-01T00:00:00.000Z",
          "duration_ms": 1200,
          "command_trace_ref": "<64-hex command trace digest>",
          "output_artifact_hashes": { "transcript.txt": "<64-hex output digest>" },
          "checker_output_ref": "<64-hex checker output digest>",
          "exit_status": { "code": 0 },
          "failures": [],
          "measured_metrics": {
            "task_correctness": { "value": 1, "unit": "ratio" },
            "compatibility": { "value": 1, "unit": "ratio" },
            "resource_use": { "value": 1200, "unit": "ms" }
          },
          "assertion_identities": ["<assertion id>"],
          "evidence_provenance": "live_host_execution"
        }
      ],
      "qualitative_receipts": [
        {
          "schema_version": "2.0.0",
          "receipt_id": "receipt-qual-001",
          "trial_id": "<trial id from compose show>",
          "plan_digest": "<64-hex plan digest>",
          "track": "universal-quality",
          "subject_ref": {
            "kind": "WorkflowCandidateArtifact",
            "id": "<candidate id>",
            "revision": "<64-hex candidate artifact digest>"
          },
          "trial_artifact_refs": { "transcript": "<64-hex transcript digest>" },
          "rubric_digest": "<64-hex rubric digest>",
          "rubric_version": "1.0.0",
          "judge_identity": { "judge_id": "judge:independent" },
          "rationale": "The transcript shows the declared contract without gate violations.",
          "uncertainty": 0.05,
          "item_verdicts": {
            "task_adequacy": { "score": 1, "verdict": "pass" },
            "instruction_gate_compliance": { "score": 1, "verdict": "pass" },
            "transition_burden": { "score": 0.8, "verdict": "pass" }
          }
        }
      ]
    }
  },
  "rationale": "Every listed trial has a live execution and an independent qualitative judgment.",
  "evidence_refs": ["<S08 plan set root from compose status>", "<S08 receipt request root from compose status>"]
}
```

`evidence_provenance` must be `live_host_execution` and `host_identity.trust_boundary` must be
`verified_host`; the host profile must match the frozen plan. Include every preregistered metric
with the planned unit, and every hard constraint plus every qualitative dimension in
`item_verdicts`. Do not hand-edit or surrogate-fill a receipt.

### S09 selection

The S09 request has the single scope key `selection`. Submit exactly one of the two shapes below.

Default selection (the candidate must be Pareto-supported across every task profile):

<!-- metis-example: S09-selection-default -->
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
      "default_candidate_id": "<candidate id>",
      "rationale": "The candidate preserves task correctness and gate compliance across every profile.",
      "profile_rationales": {
        "<profile task id>": "No regression on this profile; every dimension is equal or better."
      },
      "source_contributions": {
        "<framework id>": {
          "practice_ids": ["<practice id>"],
          "rationale": "This framework contributes an included non-excluded practice to the selected graph."
        }
      },
      "alternative_rationales": {
        "<unselected candidate id>": "Retained as a fallback because its transition burden is higher."
      },
      "superiority_claims": []
    }
  },
  "rationale": "Strict Pareto dominance with complete profile and source-contribution rationales.",
  "evidence_refs": ["<S08 comparison set root from compose status>", "<S07 candidate set root from compose status>"]
}
```

HITL escalation when no candidate is Pareto-supported:

<!-- metis-example: S09-selection-hitl -->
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
      "product_decision": {
        "question": "Which workflow trade-off should become the canonical Thread v3?",
        "context": "Candidate A has full coverage; Candidate B has lower resource use, so no candidate dominates.",
        "options": ["candidate-a", "candidate-b"]
      }
    }
  },
  "rationale": "The Pareto frontier has no strictly dominant candidate.",
  "evidence_refs": ["<S08 comparison set root from compose status>"]
}
```

For a default, `profile_rationales` must name every task profile exactly once,
`source_contributions` must name every original framework with at least one included practice, and
`alternative_rationales` must name every unselected candidate. For a product decision, supply a
question, context, and at least two options. After the human answers, submit a new
`select_default` submission with `supersedes` set to the prior pending submission ref.

### Stage verdict key summary

| Stage | `kind` | Required `verdicts` keys |
|-------|--------|--------------------------|
| S01 | `atomization` | one key per skill or `source_unit:*` scope entry |
| S02 | `basis-audit` | one key per atom, obligation, and source unit in scope |
| S03 relations | `relations` | `block:<key>` (with `cell_keys`) or `cell:<atom-a>::<atom-b>` |
| S03 shared core | `shared-core` | `classes`, optional `domain_separations` |
| S04 | `composition` | `bundle_specs`, `modes`, `source_realizations`, `practice_dispositions`, `conflict_resolutions` |
| S07 | `workflow-proposals` | `candidates`, optional `no_alternative_review` |
| S08 plans | `workflow-trial-plans` | `trial_plans` |
| S08 receipts | `workflow-trial-receipts` | `trial_receipts` |
| S09 | `workflow-selection` | `selection` |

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
