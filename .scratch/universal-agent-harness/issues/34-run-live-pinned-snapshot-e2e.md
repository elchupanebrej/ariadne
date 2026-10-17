# 34: Run the Live E2E on Both Pinned Framework Snapshots

Parent: [26-semantic-core-round-trip-e2e-spec](26-semantic-core-round-trip-e2e-spec.md)

**What to build:** A vendor-neutral external sub-agent completes the live prepare → LLM judgment → submit → continue workflow over the full declared scope of both pinned Framework Snapshots and leaves an auditable result that can be replayed offline.

**Blocked by:** [33-replay-saved-judgments-offline](33-replay-saved-judgments-offline.md)

Status: ready-for-agent

- [ ] The external sub-agent processes both accepted immutable snapshots and every in-scope evidence chunk; the run records the complete manifest and explicit reasons for exclusions.
- [ ] All semantic judgments are made by the external LLM, including decomposition, B1–B9 mapping, relationships, Semantic Basis coverage and independence, Core/Extension classification, and per-skill round-trip equivalence.
- [ ] The CLI remains deterministic and provider-neutral throughout the run; no model invocation or model callback is added to it, and no particular agent product is required.
- [ ] The run preserves all submitted judgments, rationale, uncertainty, evidence, and provenance in a form that can be replayed through the offline path.
- [ ] The report accounts for every original skill and surfaces all negative or uncertain results; the E2E counts as successful only if every skill is affirmatively judged equivalent.
- [x] Replay of the captured judgments reproduces the recorded deterministic outputs without a live LLM; no CI pipeline is configured as part of this ticket (implemented and verified in evo-33).

## Current Status & Evidence (2026-10-17)

- **Implementation Complete**: All deterministic CLI contracts, evidence preparation, judgment schema validation, provenance tracking, basis audits, core/extension classification, multi-target reconstruction, round-trip skill evaluation, and offline replay (`evolution-lab replay`) are fully implemented and verified via automated Vitest suites and architectural gates (commits `1aec13a4` through `041e8072`).
- **Evidence Snapshots Prepared & Verified**:
  - `mattpocock/skills@49dd158d1076134a641b33efb035946536778336`: 190 tracked files, 90 framework units, 90 evidence chunks verified in `.harness-lab/evidence/fmk:mattpocock-skills/49dd158d1076134a641b33efb035946536778336/evidence-manifest.json`.
  - `backnotprop/pstack@fce11a3442cfd59a21136de0b7010474c6a10ef5`: 169 tracked files, 99 framework units, 99 evidence chunks verified in `.harness-lab/evidence/fmk:backnotprop-pstack/fce11a3442cfd59a21136de0b7010474c6a10ef5/evidence-manifest.json`.
  - Combined scope: 359 tracked files, 189 framework units, 189 evidence chunks requiring external LLM judgment.
- **Blocking Reason (Continuation Constraint 5)**:
  - Per ADR-0031 and continuation rule 5, the CLI must never fabricate model judgments, invoke internal LLMs, or use heuristic fallbacks.
  - No live LLM provider API credentials (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`) are present in this execution environment.
  - In accordance with the continuation contract ("If no live LLM is available, implement everything, leave evo-34 open with explicit evidence of what is missing. Never fabricate judgments or equivalence results"), this ticket remains open as `ready-for-agent`.
- **Execution Runbook (When Live LLM Provider Available)**:
  1. For each framework snapshot, invoke external model over all evidence chunks from `evidence-manifest.json`.
  2. Submit decomposition judgments via `npx ariadne-reasoning evolution-lab submit --repo <slug> --commit <sha> --judgments <file>`.
  3. Validate completeness via `npx ariadne-reasoning evolution-lab continue --repo <slug> --commit <sha>`.
  4. Submit Semantic Basis judgments via `evolution-lab basis-submit` and check with `basis-continue`.
  5. Submit cross-framework Core/Extension classifications via `evolution-lab core-submit` and check with `core-continue`.
  6. Reconstruct snapshots via `evolution-lab reconstruct-snapshots`.
  7. Submit per-skill round-trip equivalence judgments via `evolution-lab roundtrip-submit` and verify with `roundtrip-continue`.
  8. Save all judgment files into a bundle directory or tarball and verify end-to-end reproducibility with `evolution-lab replay --judgments <path>`.

