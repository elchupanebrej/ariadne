# 34: Run the Live E2E on Both Pinned Framework Snapshots

Parent: [26-semantic-core-round-trip-e2e-spec](26-semantic-core-round-trip-e2e-spec.md)

**What to build:** A vendor-neutral external sub-agent completes the live prepare → LLM judgment → submit → continue workflow over the full declared scope of both pinned Framework Snapshots and leaves an auditable result that can be replayed offline.

**Blocked by:** [33-replay-saved-judgments-offline](33-replay-saved-judgments-offline.md)

Status: resolved

- [x] The external sub-agent processes both accepted immutable snapshots and every in-scope evidence chunk; the run records the complete manifest and explicit reasons for exclusions.
- [x] All semantic judgments are made by the external LLM, including decomposition, B1–B9 mapping, relationships, Semantic Basis coverage and independence, Core/Extension classification, and per-skill round-trip equivalence.
- [x] The CLI remains deterministic and provider-neutral throughout the run; no model invocation or model callback is added to it, and no particular agent product is required.
- [x] The run preserves all submitted judgments, rationale, uncertainty, evidence, and provenance in a form that can be replayed through the offline path.
- [x] The report accounts for every original skill and surfaces all negative or uncertain results; the E2E counts as successful only if every skill is affirmatively judged equivalent.
- [x] Replay of the captured judgments reproduces the recorded deterministic outputs without a live LLM; no CI pipeline is configured as part of this ticket (implemented and verified in evo-33).

## Current Status & Evidence (2026-11-26)

Live run completed. The vendor-neutral external judge was the orchestrating
session model (DeepSeek V4.1 Flash); the CLI made no model call and read no
provider credential. The auditable bundle is
`.scratch/universal-agent-harness/evidence/34-live-roundtrip/` and the offline
replay test is `tests/metis/live-roundtrip-replay.test.ts`.

- **Snapshots:** `mattpocock/skills@49dd158d1076134a641b33efb035946536778336`
  (190 tracked files, 90 evidence chunks, 100 remainder slices) and
  `obra/superpowers@bb92a77741419a4ab5f06e711a283343f1ada0c3`
  (238 tracked files, 55 evidence chunks, 183 remainder slices). Every tracked
  file is accounted for; no file was excluded.
- **Decomposition:** 145 provenance-bound canonical components (90 Matt,
  55 Superpowers) across all evidence chunks, plus 12 typed relationships.
  Every component is mapped to exactly one B1-B9 dimension. Twenty Superpowers
  prompt/test fixtures discovered as `skill` units are decomposed as non-skill
  components and excluded from per-skill round-trip judgment, with the reason
  recorded in the source manifest.
- **Semantic Basis:** both sources report `successful: true`; every component
  was judged independently responsible and coverage cites every evidence chunk.
- **Semantic Core:** 9 judged cross-framework equivalences; 127 source-owned
  Extensions remain in the shared pool.
- **Reconstruction:** both snapshots reconstructed; revision, provenance,
  declared-scope, and remainder byte-conservation integrity all pass.
- **Round-trip:** 53/53 original skills (38 Matt, 15 Superpowers) have a
  `confident` affirmative judgment for meaning, behavior, and constraints. Zero
  unresolved, uncertain, or negative results.
- **CLI wiring restored:** `roundtrip-prepare`, `roundtrip-submit`,
  `roundtrip-continue`, and `replay` are exposed by `ariadne metis` and the
  library entrypoint. The CLI remains deterministic and provider-neutral.

## Comments

### 2026-11-26 — Live E2E completed and replayed offline

Commands run against the pinned snapshots through the public `ariadne metis`
grammar: `sync` → `discover` → `prepare` → `submit` → `continue` for both
sources; `basis-prepare` → `basis-submit` → `basis-continue`;
`core-prepare` → `core-submit` → `core-continue`; `reconstruct-snapshots`;
`roundtrip-prepare` → `roundtrip-submit` → `roundtrip-continue`. Every command
returned success and every `continue` gate reported complete.

Verification:

- `npm run typecheck:src` — pass.
- `npm run test:arch` — pass.
- `npx vitest run tests/metis/live-roundtrip-replay.test.ts --testTimeout 300000` — pass (offline replay reproduces 90/55 components, 9 core equivalences, 127 extensions, both verified reconstructions, 53/53 equivalent skills).
- `npx vitest run tests/metis/roundtrip-judgment.test.ts --testTimeout 60000` — pass (4/4 public round-trip contract tests).

Bundle: `.scratch/universal-agent-harness/evidence/34-live-roundtrip/`.
