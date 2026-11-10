# Seal Prerequisites, Approval Policy, and Workspace Activation

Type: research
Status: resolved
Blocked by: 03-post-migration-command-surface-and-storage
Labels: wayfinder:research

## Question

What are the exact prerequisites, programmatic API calls, and CLI invocations for S10 (candidate compilation), S11 (generation seal), and S12 (workspace activation), and how does activation update the workspace safely without triggering 9p git porcelain issues?

## Context

`handoff.md` notes that generation sealing and activation have strict invariants (`src/metis/composition/generation-seal.ts` and `generation-activation.ts`):
- S10 must be published by `nav candidate compile` into an isolated staging root.
- S11 approval policy (`stage_roots.S11_policy`) must exist prior to seal, configured via programmatic API (`updateCompositionApprovalPolicy`), as there is no dedicated CLI subcommand.
- Seal inputs require: `run_id`, `candidate_manifest`, `snapshot_root`, `generation_root`, `host_pilot`, `completion_evidence`, `passthrough_skill_slugs`.
- Activation writes to `--workspace-root` and modifies `.agents/skills/`.

Research scope:
1. How does an agent configure the S11 approval policy in practice if there is no CLI subcommand?
2. What are the exact contents of `completion_evidence` and `host_pilot`?
3. How does `compose activate` handle workspace materialization, and what post-activation validation (e.g. `nav route`) confirms the Golden Path is active?

## Answer

Research confirmed against HEAD (`964ec2ed`) across `src/metis/composition/generation-seal.ts`, `generation-activation.ts`, `coordinator.ts`, and `src/metis/cli/compose.ts`:

### 1. S11 Approval Policy Configuration
- **No CLI subcommand exists** in `compose.ts`. It must be established via `updateCompositionApprovalPolicy` (`src/metis/composition/coordinator.ts:3399-3428`).
- **Policy Schema** (`GenerationApprovalPolicySchema`, `generation-policy.ts:4-11`):
  ```json
  {
    "schema_version": "1.0.0",
    "policy_version": "mandatory-live-evidence-1",
    "trusted_hosts": ["<host-id>"],
    "required_evidence_provenance": ["live_host_execution"],
    "allow_surrogate_replay": false,
    "allow_untrusted_self_report": false
  }
  ```
- **Execution**: Can be set via a short Node runner importing `FileAnalysisArtifactStore`, `getCompositionStatus`, and `updateCompositionApprovalPolicy` from `src/metis/composition/`. Attempts to seal without `stage_roots.S11_policy` fail with `MISSING_TRUST_POLICY`.

### 2. Seal Input Schema (`SealInput` / `compose seal --input <file>`)
CLI invocation:
```bash
ariadne metis compose seal --input <seal-input.json> [--storage-root .ariadne/metis] [--json]
```
Required JSON fields:
- `run_id`: Active coordinator run identifier.
- `candidate_manifest`: Path to `generation-manifest.json` from `nav candidate compile`.
- `snapshot_root`: Snapshot root directory (`.ariadne/metis/snapshots`).
- `generation_root`: Generation root (`.ariadne/metis/generations`). Invariant: must be a direct child of `storage-root`.
- `host_pilot`: Object conforming to `HostPilotSubmissionSchema` containing `plan` (`track: "host-pilot"`), `host_config` (matching trusted host), `execution` (`exit_status: { code: 0 }`, `evidence_provenance: "live_host_execution"`), and `protocol_evidence_ref` (CAS digest of protocol verification).
- `completion_evidence`: Object conforming to `CurrentLifecycleCompletionEvidenceSchema` containing `report: LifecycleCompletionReport` (from `describeCompletion(status, store)`), where requirements R01–R08 are satisfied and R09–R10 are unsatisfied.
- `passthrough_skill_slugs`: Array of retained unmanaged skill slugs matching candidate digest.
- `candidate_gate_report` (optional).

### 3. S12 Workspace Activation and 9p Mount Safety
CLI invocation:
```bash
ariadne metis compose activate \
  --generation <generation:id> \
  --generation-root .ariadne/metis/generations \
  --workspace-root <workspace-path> \
  --expected-active <id|none> \
  [--git-policy not-required] \
  [--storage-root .ariadne/metis] \
  [--json]
```
Key architectural behaviors:
- **Symlink Indirection**: Activation **never** does mass file copies into `.agents/skills`. It constructs an immutable view at `.ariadne-activation/views/<activation-id>` and replaces a single active pointer symlink (`.ariadne-activation/active-view`). The workspace `.agents/skills` is aliased via symlink to `../.ariadne-activation/active-view/namespace/skills`.
- **`--git-policy not-required`**: Completely bypasses all git inspection subprocesses (`git rev-parse`, ref updates), preventing 9p mount hangs and timeouts (`GIT_RECORDING_TIMEOUT`).
- **`--expected-active`**: Enforces optimistic concurrency (`none` for initial bootstrap, `generation:<digest>` for subsequent updates).

### 4. Post-Activation Verification
1. `ariadne metis nav inventory --workspace-root <workspace> --json`: Verifies active skill directory symlinks and confirms no broken references or collisions.
2. `ariadne metis nav catalog --generation <id> --json`: Lists all approved Golden Path skills.
3. `ariadne metis nav route --generation <id> --task <task.json> --json`: Verifies deterministic route execution against the active Thread.
4. `ariadne metis compose status --run <run_id> --json`: Confirms `approval_state: "approved"` and R01–R08 satisfied.
