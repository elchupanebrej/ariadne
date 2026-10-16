# evo-submit-decomposition — Summary (ticket 28)

Vendor-neutral external agent turns all in-scope evidence from both Framework
Snapshots into provenance-bound Canonical Components via a resumable
prepare → submit → continue CLI loop. The external LLM makes every semantic
decision; the CLI only validates and persists.

## What was built

- `src/evolution-lab/evidence/submit.ts` (new): pure deterministic
  `validateSubmission()` / `mergeSubmission()` / `describeDecompositionStatus()`.
  A submission carries `judgments_version`, `framework_id`, `commit_sha`,
  judged components (canonical `ComponentDefinition` + `evidence_chunk_ids` +
  `rationale` + `uncertainty` + `verdict: confident|uncertain|negative` +
  optional heuristic signals) and judged typed relationships. Validation checks
  submission schema, framework/revision match, component IDs (incl. embedded
  dimension coherence), evidence-chunk references against the manifest,
  provenance revision + repository binding, relationship endpoint existence, and
  typed endpoint contracts (`RELATIONSHIP_CONTRACTS`, e.g. `constrains` from
  Policies/Contracts). Lexical/structural `heuristic_signals` travel as evidence
  and never decide acceptance. Merging is keyed by entity id, so the agent can
  resume across chunks. Status is `complete` only when every manifest chunk is
  covered by a confident component judgment with no uncertain/negative
  judgments remaining — missing/invalid/uncertain work stays visible.
- `src/evolution-lab/cli/submit.ts` (new): `evolution-lab submit --repo <id>
  [--commit <sha>] --judgments <path>`. Requires prepared evidence (exit 2
  without it), validates the submission, persists
  `.harness-lab/evidence/<framework_id>/<sha>/judgments.json` with rationale
  and uncertainty, and returns the standard JSON envelope with chunk
  accounting. No model flag exists on this path; unknown flags exit 2.
- `src/evolution-lab/cli/continue.ts` (new): `evolution-lab continue --repo
  <id> [--commit <sha>]`. Reports `complete`, `judged/missing_chunk_ids`,
  component/relationship counts, and uncertain/negative id lists from the
  evidence manifest plus accumulated judgments. Deterministic only.
- Wiring: `cli/runner.ts` (help + dispatch), `cli/index.ts`,
  `evolution-lab/index.ts`, `ingestion/storage.ts` (`resolveJudgmentsPath`).

## Acceptance mapping (ticket 28)

1. Resumable prepare → submit → continue — first chunk submits accepted with
   `complete: false` + `missing_chunk_ids`; second chunk merges; `continue`
   reports progress then completion.
2. LLM decides atoms/B1–B9/relationships incl. B5 — components span
   Operations/Contracts/Policies with `constrains` typed relationship;
   dimension declared once per component and enforced against the B1–B9 enum.
3. CLI validates IDs/revisions/refs/schema/provenance, persists
   rationale+uncertainty — six rejection cases (unknown chunk, malformed id,
   dimension/id mismatch, foreign revision, ghost endpoints, contract
   violation) exit 1 and persist nothing.
4. Full chunk accounting; heuristics evidence-only — heuristics persist
   alongside the judgment without changing the judged dimension.
5. Missing/invalid/uncertain visible, never complete; no live model —
   uncertain+negative test stays `complete: false`; submit without evidence
   and `--enable-llm` both exit 2.

## Verification

- New `tests/evolution-lab/submit-decomposition.test.ts`: 5/5 green (public
  CLI seam, local git fixture, saved structured judgments only).
- Neighbors green: evidence-preparation, decomposition, cli, registry,
  snapshot-ingestion, snapshot-verified-read (31), analyze-cli, comparison,
  reconstruct-cli, reconstruction (32), daemon, evaluation, quality-audit,
  synthesis, visualization (45), cli-integration + cli contract +
  evidence-ingest (44, after `npm run build`), `npm run test:arch` (2/2).

## Scope notes

- `src/evolution-lab/` submit/continue path + focused tests only. No basis
  audit, core/extension classification, reconstruction, or replay (tickets
  29+). No model invocation or model-callback path (ADR-0031). Snapshot-read
  files untouched. `bin/`/`dist/` are build outputs (ignored, not committed).
- Tickets 26/27/28 markdown files are absent from this worktree (base predates
  them); specs were read from the main checkout read-only — no files copied in.
- Note: the submit/continue implementation and its tests were already present
  in the worktree as uncommitted changes on pickup; this task verified them
  (full test matrix above), reviewed the wiring diff, and committed atomically.
