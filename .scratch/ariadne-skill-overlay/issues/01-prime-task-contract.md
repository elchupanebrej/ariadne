# 01 — Manual priming and contract continuity across skill switches

**What to build:** Manually activate a thin priming skill and keep Ariadne's epistemic obligations active across downstream skill switches in the current task, without editing Matt Pocock skills or changing the harness.

**Blocked by:** None — can start immediately.

**Status:** resolved

- [x] Honor the resolved applicability and artifact-authority decisions: use versioned fragment references, distinguish tracker status from epistemic readiness, and review semantic changes without treating typo corrections as new decisions.
- [x] The primer is discoverable and usable through the repository's supported skill packaging conventions; its name and invocation are documented.
- [x] Substantive epistemic rules remain in Ariadne; the primer supplies activation, task scope, targeted rule references, and continuation obligations without duplicating the methodology.
- [x] A demonstrated task reads the relevant Epistemic Graph branch, checks grounds, performs a downstream procedure, persists decision-significant learning, and re-evaluates affected conclusions.
- [x] Switching downstream skills preserves the active task contract; a new task does not inherit unrelated assumptions, and merely discussing a skill does not activate its workflow.
- [x] Handoffs expose current graph references, unresolved dependencies, provisional conclusions, and the next epistemic obligation using actual persisted artifacts.
- [x] Graph read or write failure is reported without claiming successful persistence or readiness; dependent conclusions are not presented as established.
- [x] The implementation preserves the Epistemic Focus Boundary and existing graph gates, introduces no parallel decision ledger, and does not require a node for routine edits.
- [x] Packaging/resource checks and a repeatable observable session evaluation cover activation, switching, non-activation, and graph failure. Record configuration, skill versions, initial graph, action trace, graph changes, and the evaluation rationale; do not claim programmatic enforcement.

- [x] Demonstrate separate tracker and epistemic readiness with a ready-for-agent artifact whose critical premise is falsified; preserve tracker ownership and prevent dependent execution.
- [x] Demonstrate semantic document-change detection, nonsemantic typo handling, and invalidation without a replacement decision; preserve historical choices and versioned fragment references.

**Validation contract:** Test observable task behavior through supported graph interfaces. Preserve versions, configuration, initial state, inputs, actions, final graph/document changes, and rationale. Repeat critical cases independently with varied inputs and report actual outcomes. Fabricated evidence, bypassed hard constraints, dependent execution after invalidation, or expanded authority block acceptance; untested configurations remain unverified. No exact run-count threshold or universal reliability guarantee is implied.

## Comments

Implemented 2026-09-14 on `codex/first-version`.

The thin manual primer is `.agents/skills/ariadne-prime/SKILL.md`, invoked as
`/ariadne-prime`, with `disable-model-invocation: true`. Substantive cross-skill
rules live in `.agents/skills/ariadne/rules/composition.md`; the primer supplies
activation, task scope, rule routing, continuation payload, and the boundary,
and copies no operation-rule text. Packaging follows the canonical-skill
convention: `example/check.mjs`, `package.json` `files`,
`tests/skills/canonical-skills.test.ts`, `scripts/pack-smoke.mjs`, and
`scripts/link-skill.{sh,ps1}`.

Per-AC evidence (all line numbers refer to
`evaluations/01-prime-task-contract/evidence/commands.log`; final graphs are in
`evaluations/01-prime-task-contract/evidence/artifacts/`):

- **Versioned fragments, readiness, semantic vs typo.** `composition.md`
  § Artifact links and freshness. E6 (lines 900-1007): a typo correction changed
  the file digest with zero graph events; a semantic R1 change recorded a v2
  fragment with `NEEDS_REVIEW` while v1 stayed in the append-only record; E5
  (lines 828-898) shows a `ready-for-agent` ticket whose critical premise ASM-3
  was falsified: DEC-3 re-opened, dependent execution did not start, and the
  ticket file hash was unchanged (tracker ownership preserved, no auto-sync).
- **Discoverable/usable primer.** `npm run skills:link` linked `ariadne-prime`
  into both host skill roots; `example/check.mjs` and `npm run pack:smoke`
  verify frontmatter, invocation, and every referenced Ariadne rule
  (`evidence/packaging.log`, `evidence/pack-smoke.log`).
- **Rules remain in Ariadne.** Primer content is activation/scope/routing/
  continuation/boundary only; applicability, grounds, artifact links,
  readiness, and failure are normative in `rules/composition.md`.
- **Demonstrated task.** E1a (lines 159-617, downstream `/tdd`) and E1b (lines
  617-751, downstream `/diagnosing-bugs`) read the branch, checked grounds, ran
  the downstream procedure, persisted EVD nodes, and re-evaluated after
  invalidation (DEC-1 re-opened then superseded; CAN-3 invalidated).
- **Switching, new task, non-activation.** E1a switched `/tdd` →
  `/code-review` under the same contract (lines 600-616); E2 (lines 752-781)
  shows discussing `/prototype` created no artifact and an unrelated new task
  left the E1a canonical record byte-identical.
- **Handoff.** `evidence/handoff.md` plus the `report` output (lines 553-599)
  carries goal, scope, graph/card references, unresolved dependencies,
  provisional conclusions, and the next obligation from actual persisted
  artifacts.
- **Graph failure.** E3 (lines 783-826): corrupt read
  `CORRUPT_PERSISTED_HISTORY`, unreadable read `PERMISSION_DENIED`, read-only
  write failed with the canonical record hash unchanged. The trace claims
  neither persistence nor readiness.
- **Focus boundary, no parallel ledger, no routine nodes.**
  `composition.md` § Trigger/scope and Failure reporting plus the primer
  Boundary; E6a wrote no node for a typo correction; no scheduler, hook, or
  second ledger was added.
- **Repeatable evaluation.** `evaluations/01-prime-task-contract/run.sh`
  reproduces every scenario; configuration and file digests are recorded at
  lines 1-8, and PASS/FAIL hash checks at lines 781, 826, 896, and 938.

Checks: `npm run typecheck` passed; `npm run pack:smoke` passed including the
installed-package primer checker; full `npm test` passed on rerun (92 files,
1019 tests). The first full-suite run had one transient failure in
`tests/e2e/mode-d.test.ts` under parallel load; it passed in isolation and on
rerun (`evidence/test-suite.log`, `evidence/test-suite-rerun.log`).

Review: the `code-review` skill's parallel sub-agent form is unavailable in this
session, so the limitation was disclosed and the actual staged changes were
reviewed on separate Standards and Spec axes
(`evaluations/01-prime-task-contract/review.md`).

Unverified: host skill-list refresh timing (a host that caches skills may need a
reload before `/ariadne-prime` appears); only Node v24.17.0 on WSL2 was
exercised. Behavioral compliance is model-followed, not programmatically
enforced. No universal reliability claim is made.

