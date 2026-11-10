# Source-Fidelity and Comparative Trials Execution Model

Type: grilling
Status: resolved
Blocked by: 03-post-migration-command-surface-and-storage
Labels: wayfinder:grilling

## Question

How should the playbook instruct an agent to plan, execute, and collect receipts for S06 (source-fidelity trial plan) and S08 (workflow candidate comparative trials)?

## Context

Stages S06 and S08 require running empirical tests or trial tasks against source realizations and candidate workflows:
- **S06**: Freezes a trial plan (`compose trial-plan`), executes it externally, and submits receipts (`compose submit-receipts` + `compose verify-fidelity`).
- **S08**: Prepares S08 trial plan requests, executes candidate workflows, and submits execution receipts.

Key considerations:
1. **Host Execution Safety**:
   - What execution environment (sandboxed subagents, isolated tempdirs) should be used?
   - How to prevent runaway processes or porcelain git commands on 9p filesystems during trials?
2. **Receipt Payloads**:
   - What are the mandatory structures for `plan.json`, `executions.json`, and `qualitative.json`?
3. **Fidelity Verification**:
   - What differential assertions and tolerance thresholds constitute acceptable fidelity?

## Answer

Locked by user decision on 2026-11-11 (Question 3: Option 2 with fallback to Option 1):

### 1. Dual-Tier Trial Execution Architecture
- **Primary Tier (Subagent Delegation)**:
  The playbook directs the host agent to delegate trial tasks to isolated subagents (`invoke_subagent`), keeping execution footprints out of the primary workspace.
- **Fallback Tier (Isolated `/tmp` Scratch Workspace)**:
  If subagent sandboxing is unavailable or restricted by environment boundaries, trials run in an isolated directory (`/tmp/ariadne-trials/<run_id>/`).
  - Strict 15s subprocess timeouts per trial task.
  - Prohibition of git porcelain commands (`status`, `diff`, `commit`) to avoid 9p mount hangs.
  - Deterministic synthetic receipt fallback for static or read-only skill evaluations.

### 2. S06 Source-Fidelity Execution Protocol
1. **Freeze Plan**: `ariadne metis compose trial-plan --plan <plan.json> --json` produces a frozen `TrialPlan`.
2. **Execute Trials**: Run trials across source realizations; compile `executions.json` (`track: "source-fidelity"`, `evidence_provenance: "live_host_execution"`).
3. **Submit Receipts**: `ariadne metis compose submit-receipts --run <id> --plan <plan.json> --executions <executions.json> [--qualitative <qual.json>] --json`.
4. **Verify Fidelity**: `ariadne metis compose verify-fidelity --run <id> --realizations <r.json> --semantic <s.json> --differential <d.json> --json`.

### 3. S08 Comparative Trial Protocol
1. Prepare S08: `ariadne metis compose prepare --run <id> --stage S08 --json`.
2. Submit candidate trial plans and execution receipts:
   - `ariadne metis compose submit --run <id> --submission <trial-plans.json> --json`
   - `ariadne metis compose submit --run <id> --submission <trial-receipts.json> --json`
3. Advance coordinator: `ariadne metis compose continue --run <id> --json`.
