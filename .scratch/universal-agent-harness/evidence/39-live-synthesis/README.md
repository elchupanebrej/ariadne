# Ticket 39 — Live external judgment bundle

Status: **live run completed**. Date: 2026-11-26.

This directory holds the auditable output of one live `prepare → judgment → submit → continue`
cycle for synthesis conflicts on the pinned pair. It also holds the saved judgment set used by
`tests/metis/live-synthesis-replay.test.ts`.

## Live versus recorded

- **Live** means the semantic verdicts in `judgments/` were produced by the external agent model
  running this session (DeepSeek V4.1 Flash), not by the CLI. The CLI called no model, accepted
  the submitted verdicts, and performed deterministic validation and compilation.
- **Recorded** means `replay.json` plus the saved files in `judgments/` are the replayable copy
  of that live judgment set. Replay is offline and invokes no model.
- No provider API key, credential, or live-host claim was used or fabricated. The external judge
  is the orchestrating agent itself.

## Pinned inputs

| Framework | Commit | Snapshot digest |
|---|---|---|
| `mattpocock/skills` | `49dd158d1076134a641b33efb035946536778336` | `70a917a76b9c0f04122d994a07116ff3dec4d1364767da39b7b0493924dd6edb` |
| `obra/superpowers` | `bb92a77741419a4ab5f06e711a283343f1ada0c3` | `db25a1f8fbd22f42cfd04c55fbdadbdfa109ae93c8ee2c1b2b9eeb5052fc1366` |

`source-manifest.json` records the full source revisions, inventory roots, manifest and archive
digests, and the compose request. Inventories cover 38 Matt skills / 190 files and 15 Superpowers
skills / 238 files.

## Run shape

- S00 → S01: 53 skills atomized from their real pinned text, plus every non-skill source unit
  conserved as non-normative.
- S02: every atom accepted as independently responsible and every mandatory obligation covered.
- S03: all 1,378 atom pairs judged. Three pairs were judged `CONFLICT`; the remaining 1,375 were
  submitted as `INDEPENDENT` with no conflict asserted. No shared identity classes are claimed in
  this conflict-focused cycle.
- S04: one explicit `alternative_mode` resolution per quarantined atom, using five declared modes.
- S05: one shared bundle compiled and all 53 source realizations generated. Final stage `S05`,
  next request `S06`.

Run id: `run-d208bb4e564d2ff5`. Final revision: `rev-008`.

## Judged conflicts and resolutions

All three conflicts are resolved explicitly. No `needs_evidence` or unresolved conflict remains.

1. `mattpocock-skills:tdd` vs `superpowers:test-driven-development`
   - Conflict: refactoring inside the red-green loop versus refactoring in the review stage, and
     whether test seams require a human confirmation gate.
   - Resolution: both kept as modes — `mode:tdd-review-refactor` and `mode:tdd-refactor-in-loop`.
2. `mattpocock-skills:implement-spec` vs `superpowers:subagent-driven-development`
   - Conflict: maximum-concurrency implementer subagents in isolated worktrees versus a strict
     no-parallel-implementers controller policy.
   - Resolution: both kept as modes — `mode:parallel-worktree-implementers` and
     `mode:sequential-subagent-controller`.
3. `mattpocock-skills:implement-spec` vs `superpowers:executing-plans`
   - Conflict: mandatory implementer/merger subagents per ticket versus inline execution with no
     subagent per task.
   - Resolution: both kept as modes — `mode:parallel-worktree-implementers` and
     `mode:inline-plan-execution`.

Each resolution in `judgments/s04-conflict-judgments.json` carries a rationale, source-file
evidence references, uncertainty, and a winning mode. All cite the declared invariant
`inv:mode-separated-conflict-policies`. The compiled bundle records the same resolutions in
`accepted/s05-bundle-artifact-set.json` under `conflict_judgments`.

Near-misses reviewed and **not** judged conflicts: `to-spec` versus `brainstorming` (the user's
explicit invocation is the documented opt-out), `prototype` versus TDD (throwaway prototypes are
an explicit TDD exception), and `wayfinder` versus `implement-spec` (planning versus execution
phase, not simultaneous policy).

## Replay

Offline replay uses the same compose contract and no model:

```bash
npx vitest run tests/metis/live-synthesis-replay.test.ts --testTimeout 600000
```

The test rebuilds S00 → S05 from the pinned snapshots and the saved judgment files, then asserts
the same conflict judgments, bundle load identities, realization content hashes, and per-skill
source commits recorded in `replay.json`.

## Files

- `source-manifest.json` — exact pinned sources, inventories, and compose request.
- `judgments/` — S01/S02/S03/S04 submissions submitted by the external judge.
- `judgments/s04-conflict-judgments.json` — condensed conflict rationale and resolutions.
- `accepted/` — accepted S03 core, S04 plan, and S05 bundle/realization artifacts.
- `run-summary.json` — run id, stage roots, final stage, next request.
- `replay.json` — replay descriptor with saved-judgment paths and expected hashes.
