# 04 — Authorized Revalidation Against Fixed Sources

**What to build:** A bounded host example reads a revalidation obligation, executes its authorized Evidence Request against fixed source inputs, and returns evidence that correctly retains or reopens the affected decision.

**Blocked by:** 02 — Read-Only Source Freshness Obligations; 03 — Durable Evidence Submission Without Duplicates.

**Status:** resolved

- [x] Demonstrate a complete obligation-to-check-to-submission-to-graph-outcome path using the existing public integration surface; include confirmation, explicit falsification, and incomplete verification.
- [x] Keep preauthorization host-owned and bound to the Evidence Request, method, declared source list, and explicit falsification criterion. Content changes retain authorization; changes to those contract elements require renewed authorization.
- [x] Respect ordinary host execution restrictions. Imported artifacts and read-only projections never grant execution authority.
- [x] Execute against a fixed copy of source inputs and bind the observation to that copy's digests. Before/after equality alone is not accepted as proof of checked content.
- [x] Verify working files changing during or after the check do not alter the historical observation and leave current-source revalidation outstanding where they differ.
- [x] Unknown checked revisions, launch errors, timeouts, and interrupted execution remain incomplete and cannot falsely reopen decisions.
- [x] Authorized explicit falsification uses existing graph semantics to reopen only affected decisions for reconsideration; it does not choose replacements. Confirming revalidation retains the decision when its source bindings remain applicable.
- [x] Retain the submission artifact before delivery and demonstrate acknowledgement-loss recovery using the same attempt. A new execution uses a new attempt identifier.
- [x] Cover two independent decisions, authority changes, fixed-copy races, and operational failures at the agreed public seams. Use ordinary demonstration fixtures rather than tuning against held-out evaluation cases.
- [x] Keep fixed-copy preparation, permissions, execution, retained artifacts, and retries host-owned; use a small example or documentation rather than introducing a runtime.

## Comments

Demonstrated in `tests/graph/authorized-revalidation.test.ts` (10 tests, all passing;
typecheck clean) via public seams only (`addNode`/`addEdge`, `readSourceFreshness`,
`submitEvidenceResult`, `invalidate`, `freshness` + `submit-evidence` CLI). Zero `src/`
changes: authorization record, fixed-copy snapshot, check runner, and retained-artifact
helpers are host-owned test-local code per ADR-0018 — no new runtime, no graph authority
mechanism, no test-only seed interfaces.
- Full path: freshness-stale obligation -> host fixed-copy check -> `submitEvidenceResult`
  -> graph outcome; confirmation retains `DEC-A`, falsification (`falsifies` edge +
  `invalidate`) reopens only `DEC-A`, incomplete (`INCONCLUSIVE` x3) leaves both decisions
  untouched; CLI test repeats obligation -> `freshness` JSON -> fixed-copy check ->
  `submit-evidence` -> canonical reference plus same-file redelivery.
- Authorization: same `HostAuthorization` covers rechecks after content edits; method,
  request, source-list, or criterion changes throw `NOT_AUTHORIZED` until renewed.
- Restrictions: `runHostCheck` requires the auth object; freshness reports and imported
  artifact bytes alone throw `NOT_AUTHORIZED`.
- Fixed-copy binding: observations carry `computeContentDigest` digests of the snapshot;
  empty-snapshot throws `MISSING_REVISION`; digest-less SUPPORTED submits but reads back
  `unknown` freshness (equality alone proves nothing).
- Race: snapshot fixed copy, mutate working files, submit — stored digests equal the
  snapshot, freshness vs current working reads `stale`/`requires_revalidation`.
- Failures: timeout/launch/interrupted/unknown-revision all submit `INCONCLUSIVE`;
  `invalidate` rejects each; no decision reopens.
- Falsification asserts `DEC-B` untouched, DEC node set unchanged, zero `supersedes`
  edges (reconsideration without replacement-choosing).
- Durability: `structuredClone`-retained artifact resubmitted after commit and after
  graph reopen returns the same id with a single EVD node; new execution/new attempt
  records distinctly.
- Fixtures are ordinary `src/parser-a.ts` / `src/parser-b.ts` contents (not held-out
  evaluation cases); two independent A/B decision chains throughout.

## Scope and verification

This ticket implements the approved Source-Bound Evidence Freshness and Minimal Codex Pilot specification. Preserve ADR 0018 and the project domain vocabulary. Use the existing EpistemicGraph Test Seam for domain behaviour, the CLI for user-facing integration, and the agreed pilot for agent behaviour. Do not expand into unselected candidate-backlog work or create test-only graph-seeding interfaces.

