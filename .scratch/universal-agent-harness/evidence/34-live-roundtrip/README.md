# Ticket 34 — Live pinned-snapshot semantic round-trip

Status: **live run completed and replayed offline**. Date: 2026-11-26.

This directory holds the auditable output of one live
`prepare → external judgment → submit → continue` cycle for the semantic-core
decomposition and per-skill round-trip over both pinned framework snapshots. It
also holds the saved judgment set used by
`tests/metis/live-roundtrip-replay.test.ts`.

## Live versus recorded

- **Live** means every semantic verdict in `judgments/` was produced by the
  external agent model running this session (DeepSeek V4.1 Flash). The CLI
  invoked no model, read no provider credential, and performed only
  deterministic hashing, validation, persistence, reconstruction, and status
  accounting. The 53 standalone skill dimension mappings were re-judged
  against the pinned text and cross-checked against the saved ticket-39 S01
  atomization; non-skill dimensions follow the unit-kind policy recorded in
  `source-manifest.json`.
- **Recorded** means `replay.json` plus the files in `judgments/` are the
  replayable copy of that live judgment set. Replay is offline and invokes no
  model.
- No API key, credential, host claim, or fabricated provenance appears in this
  bundle.

## Pinned inputs

| Framework | Commit | Snapshot digest | Tracked files | Evidenced units | Remainder slices |
|---|---|---|---|---|---|
| `mattpocock/skills` | `49dd158d1076134a641b33efb035946536778336` | `70a917a76b9c0f04122d994a07116ff3dec4d1364767da39b7b0493924dd6edb` | 190 | 90 | 100 |
| `obra/superpowers` | `bb92a77741419a4ab5f06e711a283343f1ada0c3` | `db25a1f8fbd22f42cfd04c55fbdadbdfa109ae93c8ee2c1b2b9eeb5052fc1366` | 238 | 55 | 183 |

`source-manifest.json` records the exact revisions, repository locators,
snapshot digests, evidence digests, inventory roots, unit-kind counts, and the
53 standalone skill definitions.

## Scope and exclusions

Every tracked file is accounted for as an evidence chunk or a preserved
remainder slice. No tracked file was excluded. The evidence manifests cover all
90 + 55 units and all 145 evidence chunks.

Per-skill round-trip judgment covers every standalone skill definition, which is
a `SKILL.md` file: 38 Matt skills and 15 Superpowers skills, 53 total. Twenty
Superpowers prompt fragments and test fixtures are discovered as `skill` units
by the adapter but are not standalone skills. They are decomposed as non-skill
components (Traits or Verification) and listed with this reason in
`source-manifest.json → exclusions`. This is why the decomposition has 55
Superpowers components while the per-skill round-trip has 15 Superpowers
skills.

## Run shape

- Decomposition: 90 Matt components and 55 Superpowers components, each bound
  to one evidence chunk with a full-file provenance slice. 12 typed
  relationships connect skills that invoke, depend on, or verify another
  skill.
- Semantic Basis: every component was judged independently responsible and the
  whole-source coverage judgment cites every evidence chunk. Both audits report
  `successful: true`.
- Semantic Core: 9 judged cross-framework equivalences. 81 Matt components and
  46 Superpowers components remain source-owned extensions in the shared pool.
- Reconstruction: both snapshots rebuilt from Semantic Core + Extensions +
  Preserved Remainder. Integrity checks pass for revision, provenance, declared
  scope, and remainder byte conservation. Semantic equivalence is not inferred
  by the reconstruction.
- Round-trip: all 53 original skills have a `confident` affirmative judgment
  for meaning, behavior, and constraints. No unresolved, uncertain, or negative
  skill remains.

## Judged Semantic Core

| Matt component | Superpowers component | Rationale |
|---|---|---|
| `ask-matt` | `using-superpowers` | Repository-level skill routers |
| `implement` | `executing-plans` | Execute an agreed implementation plan in-session |
| `implement-spec` | `subagent-driven-development` | Drive implementation from a spec through delegated work |
| `grill-me` | `brainstorming` | Interrogate an idea before creative work |
| `wayfinder` | `writing-plans` | Turn a large goal into a sequenced plan |
| `chief-of-staff` | `dispatching-parallel-agents` | Coordinate independent work across concurrent subagents |
| `tdd` | `test-driven-development` | Mandatory test-first red-green implementation |
| `diagnosing-bugs` | `systematic-debugging` | Reproduce and diagnose before fixing |
| `writing-for-agents` | `writing-skills` | Author instructions another agent can execute |

The widest of these judgments is `chief-of-staff` versus
`dispatching-parallel-agents` at uncertainty `0.3`: one coordinates a
long-running goal, the other dispatches independent tasks. They share the
core capability of concurrent subagent orchestration while differing in goal
duration. Thin wrappers such as `grill-me`/`grilling` were reviewed and judged
distinct because the wrapper is an independently invocable entry point with its
own text.

## Negative and uncertain results

None for per-skill equivalence. All 53 skills are `confident`, `0.02`
uncertainty, with all three aspects true. The reconstruction is verbatim for
every file, and each judgment cites the full original and reconstructed text.

The run does surface these judgment uncertainties rather than hiding them:
`chief-of-staff` ↔ `dispatching-parallel-agents` (`0.3`), `implement-spec` ↔
`subagent-driven-development` (`0.25`), and `writing-for-agents` ↔
`writing-skills` (`0.2`). All other equivalences are `0.1`–`0.2`. Component and
basis verdicts carry `0.05`, relationships `0.1`.

## Replay

Offline replay uses the same public CLI contract and no model:

```bash
npx vitest run tests/metis/live-roundtrip-replay.test.ts --testTimeout 300000
```

The test calls `ariadne metis replay` in-process with the saved judgment
directory, rebuilds the whole workflow, and asserts the recorded manifest
counts, canonical component and relationship counts, successful basis audits,
9 core equivalences, 127 extensions, both verified reconstructions, and 53/53
affirmative skill judgments.

Manual replay from the CLI:

```bash
node dist/cli/index.js metis replay \
  --base mattpocock-skills --target superpowers \
  --base-commit 49dd158d1076134a641b33efb035946536778336 \
  --target-commit bb92a77741419a4ab5f06e711a283343f1ada0c3 \
  --judgments-dir .scratch/universal-agent-harness/evidence/34-live-roundtrip/judgments \
  --out /tmp/ariadne-34-replay --json
```

## Files

- `source-manifest.json` — pinned sources, inventories, scope policy, exclusions.
- `judgments/` — live submissions: decomposition, basis, core, round-trip, and
  the per-skill verdict summary.
- `accepted/` — accepted basis audits, core classification, round-trip
  judgments, reconstruction manifests, and complete chunk accounting.
- `run-summary.json` — compact counts and outcomes.
- `replay.json` — replay descriptor with saved-judgment paths and expected
  deterministic outputs.
