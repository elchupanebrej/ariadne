# 05: Targeted implement-verification can miss architecture invariant suites

**What to build:** The implement workflow cannot land a change that violates ADR-0017 (or other architecture invariants) while its targeted test run stays green — either the invariants are always in the targeted set, or a cheap always-on gate runs them.

Blocked by: None (can start immediately).

Status: needs-triage

- [ ] Decided mechanism (documented required-suite list for implement agents / `test:arch` script / pretest hook / CI-only gate) recorded
- [ ] The narrate.ts barrel-import class of regression is structurally prevented, not just currently green

## Evidence (captured 2026-10-02)

- The `05-cli-narrate-command` implement agent ran `tests/cli/narrate.test.ts`, contract and subcommand-help suites (72/72 green) plus `tsc` — and landed `src/cli/commands/narrate.ts` importing `../../graph/index.js`, violating the ADR-0017 invariant encoded in `tests/architecture/engine-only-imports.test.ts`. Its report even listed the import as sanctioned usage.
- Only the orchestrator's full-suite run before commit surfaced it (`keeps storage internals and the graph barrel importable only inside src/graph/…: expected [Array(1)] to deeply equal []`); the one-line fix (import `../../graph/narrative-engine.js` directly) went in before the commit landed.
- Same class earlier: two verify agents "looked for `test/scenarios`" and missed `tests/scenarios`, producing a wrong spec note — targeted verification without an invariant/coverage checklist produces confidently wrong verdicts.
- Related but distinct: 2/2 graphify delivery agents + engine-08 agent DID run `tests/architecture/` when prompted; the failure mode is prompt-dependence, not capability.

## Root-cause hypothesis

Implement agents choose targeted suites by feature area; architecture invariants are cross-cutting and live outside feature areas, so nothing in the feature path pulls them in.

## Fix directions for triage

Cheapest: a required-suite clause in `docs/agents/` implement guidance (always run `tests/architecture/` + `tsc` with any `src/` change). Stronger: `test:arch` script wired into `npm run verify`/pretest, or a tiny CI job that runs only `tests/architecture/` so every PR sees it even when the full suite is noisy (see ticket 02).
