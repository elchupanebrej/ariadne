# 38: Pin the Deterministic Synthesis Conflict E2E to Two Real Snapshots

Parent: [24-llm-mediated-synthesis-conflict-analysis](24-llm-mediated-synthesis-conflict-analysis.md)

**What to build:** A deterministic S00 → S05 run on the real pinned `mattpocock/skills` and `obra/superpowers` snapshots submits an external conflict judgment and resolution, validates it, applies it, and compiles the result; saved judgments replay through the same contract.

**Blocked by:** [35-compose-conflict-resolution-contract](35-compose-conflict-resolution-contract.md)

Status: resolved

- [x] The E2E consumes components and provenance from `mattpocock/skills@49dd158d1076134a641b33efb035946536778336` and `obra/superpowers@bb92a77741419a4ab5f06e711a283343f1ada0c3` and runs S00 → S05.
- [x] The flow submits a conflict judgment and resolution, validates atom and cell refs, source commits, provenance, evidence refs, constraints, and decision fields, and applies only the submitted decision.
- [x] A missing or `needs_evidence` resolution remains explicit and blocks S05; no lexical, priority, or default rule resolves it.
- [x] The compiled output records the judgment, rationale, evidence references, uncertainty, and any applied deterministic policy.
- [x] Saved judgments replay deterministically through the same contract without a live model; fixtures are labeled test-only and kept separate from live evidence.
- [x] Synthetic fixtures remain separate unit coverage, and no model invocation path is added.
- [x] `npm run typecheck:src` and `npm run test:arch` pass.

## Comments

### 2026-11-25 — Implemented

- Added `tests/metis/pinned-snapshot-synthesis-e2e.test.ts`, which runs S00 → S05 over both pinned snapshots. The saved judgment fixture is `tests/metis/fixtures/pinned-synthesis-e2e/conflict-judgment.json` and is labeled `fixture_scope: "test-only"`.
- The E2E asserts the pinned source commits and inventories, the accepted S03 `CONFLICT` cell, one explicit S04 resolution per quarantined atom, missing and `needs_evidence` blocking with the run still resumable, and per-skill S05 provenance bound to each source commit.
- `BundleArtifactSet` now carries `conflict_judgments` (the accepted S04 resolutions keyed by atom ref) so S05 compilation records the judgment, rationale, evidence refs, uncertainty, and deterministic policy. The accepted-artifact schema validates the same shape.
- Replay runs two independent fresh workspaces from the same saved judgment and compares the accepted plan resolutions, compiled conflict judgments, bundle identities, and realization content hashes. No model invocation path was added.
- The E2E reads the provisioned snapshots under `.ariadne/metis/snapshots/` and fails closed when they are absent, matching the existing pinned composition suites. No provenance was fabricated.
- Verification: `npm run typecheck:src` (pass); `npm run test:arch` (4 files, 27 tests, pass); `npx vitest run tests/metis/pinned-snapshot-synthesis-e2e.test.ts tests/metis/composition-conflict-resolutions.test.ts tests/metis/composition-submission-examples.test.ts tests/metis/composition-bundle-compilation.test.ts --testTimeout 600000` (4 files, 23 tests, pass); `npx vitest run tests/metis/cli-integration.test.ts` (14 tests, pass); `npx vitest run tests/metis/composition-source-realizations.test.ts tests/metis/composition-workflow-proposals.test.ts` (pass).
- Pre-existing baseline failure not caused here: `tests/metis/empty-state-protocol-acceptance.test.ts` has a recorded S04 fixture that omits the ticket-35 conflict resolution for a judged `CONFLICT` atom.
