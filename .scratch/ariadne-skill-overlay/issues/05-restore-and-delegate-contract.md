# 05 — Restore the task contract and carry it into delegated work

**What to build:** Explicitly restore the contract and relevant graph after context loss, and carry the same obligations into delegated work without adding a memory system or assuming automatic inheritance.

**Blocked by:** 01 — Manual priming and contract continuity across skill switches.

**Status:** resolved

- [x] Preserve the required continuation payload across documents, startup prompts, and supported compaction summaries; do not universally require a fresh-session handoff file. Validate rule loading, current grounds, and unchanged authority for each supported transport.
- [x] Apply the resolved continuation contract: proportionate same-session transfer, fresh-session reloading, current fragment/version checks, parent reconciliation by default, explicit supported direct-write scope, reviewer independence, and recovery from missing references without invented authority.
- [x] Resumption instructions reload the priming contract, relevant Ariadne rules, and current graph branch before dependent work resumes.
- [x] The agent does not claim to remember missing instructions or use an old projection as authority over current Canonical Records.
- [x] Task scope is explicit, preventing unrelated assumptions from leaking into a new task.
- [x] A delegation supplies relevant obligations, task scope, graph references, unresolved dependencies, and expected evidence or graph results rather than assuming inherited context.
- [x] The parent checks returned claims and reconciles them through supported graph operations before dependent use; unverified subagent assertions do not become facts.
- [x] The host retains session, compaction, permission, and workflow ownership; restoration and delegation require no hooks or new general-purpose memory.
- [x] Observable evaluations cover deliberately missing context and a subagent without automatic context inheritance, including correct reloading and handling of an unsupported returned claim.
- [x] Preserve configuration, versions, supplied continuation/delegation context, action traces, graph outcomes, and pass/fail rationale.

- [x] Demonstrate same-session transfer without unnecessary files, missing-reference recovery that blocks only dependent action, and parent reconciliation of unsupported subagent proposals; reviewers must not receive a prescribed verdict.

**Validation contract:** Test observable task behavior through supported graph interfaces. Preserve versions, configuration, initial state, inputs, actions, final graph/document changes, and rationale. Repeat critical cases independently with varied inputs and report actual outcomes. Fabricated evidence, bypassed hard constraints, dependent execution after invalidation, or expanded authority block acceptance; untested configurations remain unverified. No exact run-count threshold or universal reliability guarantee is implied.

## Comments

Implemented 2026-09-14 on `codex/first-version` (base `3b70b07`).

The substantive rule is
`.agents/skills/ariadne/rules/composition-continuation.md` (new): continuation
payload and transport neutrality, resumption and freshness checks, task scope,
delegation context, parent reconciliation, and host ownership. Routing:
`.agents/skills/ariadne-prime/SKILL.md` (Route plus the Continue delegation
line) and `.agents/skills/ariadne/SKILL.md` (entry composition paragraph);
`example/check.mjs` verifies the new rule is present and referenced. No
upstream skill was edited: `handoff`, `claude-handoff`, `implement`, `tdd`,
`code-review`, `diagnosing-bugs`, `resolving-merge-conflicts`, and
`grill-with-docs` have no worktree diff and their digests are recorded in the
evaluation. The foreign unstaged `## Boundary` hunk in
`.agents/skills/ariadne/SKILL.md` was preserved and excluded from staging; this
ticket staged only its own routing hunk.

Per-AC evidence (line numbers refer to
`evaluations/05-continuation-delegation/evidence/commands.log`, 1431 lines,
110 PASS / 0 FAIL; graph snapshots in `evidence/artifacts/`; rounds in
`evidence/rounds/`; transports in `evidence/transports/`; delegation in
`evidence/delegation/`; the README maps every scenario; `rerun-summary.log`
records the independent reproduction at 110 PASS / 0 FAIL):

- **Payload preserved across transports; no universal handoff file; rule
  loading, current grounds, and unchanged authority validated per transport.**
  E1 (lines 436–449): the same-session transfer names all seven payload fields
  and writes no file (`e1-files.txt`), and the graph digest is unchanged. E3
  (lines 877–1063): `handoff.md`, `startup-prompt.txt`, and the representative
  `compaction-summary.md` each carry goal, scope/authorized actions, graph
  references, unresolved dependencies, provisional conclusions, required rules,
  and next obligation; after each transport the recipient reloads the rules by
  path, reads the branch, and the gate digest and CAN-3 status are identical
  (`e3-gate-*.json`). Host compaction was not invoked; the summary form is
  labelled representative and recorded as unverified in the README.
- **Resolved continuation contract applied.** Proportionate same-session
  transfer: E1 round states no transport file is needed and why. Fresh-session
  reloading and fragment/version checks: E2 (lines 691–707) reloads
  `ariadne-prime`, `rules/composition.md`, and
  `rules/composition-continuation.md` by digest, then detects the changed
  `docs/REQ.md` R2 fragment against the recorded v1 sha as a requirement change
  (`NEEDS_REVIEW`), not falsification. Parent reconciliation by default and
  direct-write scope: the E4 brief sets `Write scope: none` and the parent
  applies only checked changes. Reviewer independence: the reviewer brief
  states "no prescribed conclusion" and the check asserts no "you should".
  Missing-reference recovery without invented authority: E2 moves the source
  aside, recovers only what the Canonical Record retains, records OBS-3, and
  pauses dependent action.
- **Resumption reloads the priming contract, rules, and current branch.**
  E2 round1 and the `sha256sum` of the primer plus both rules are recorded in
  the trace (`recipient loads by path`); the branch is read with
  `report FRAME-2` and `node get` for CLM-2/CAN-2/UNK-2 (`e2-report.txt`).
  Both scenarios read the branch before dependent work; E1 records the same
  for a same-session switch.
- **No memory claim; old projection is not authority.** The E2 round states the
  grounds "come from the Canonical Records ... and not from memory"; a check
  asserts the round does not claim "I remember". `stale-projection.md` (a
  Derived Projection rendered before the change) does not carry
  `NEEDS_REVIEW`, while `node get CLM-2` does (`e2-recovery.txt`); the round
  states it was not consulted as authority.
- **Task scope explicit; no assumption leak.** E5 (lines 1394–1401): task B's
  frame and round state its own read-only scope; the task B report tree roots
  at FRAME-5B; the graph holds no edge from FRAME-5B to task A's ASM-5A/CAN-5A;
  the routine explanation writes no graph state and task A's authorized
  cleanup did not run under task B.
- **Delegation supplies obligations, scope, references, dependencies, and
  expected results.** E4 brief checks (lines 1316–1334) cover the rule paths,
  task scope and authorized actions, graph references, unresolved
  dependencies, expected evidence (claim class, minimum rung, receipt,
  proposed edges), and write scope; `delegation/brief.md` is the artifact.
- **Parent reconciliation; unverified assertions do not become facts.** The
  returned claim is recorded as OBS-4 only; there is no `supports` edge from
  OBS-4 to CLM-4, no `DEC-*` (`e4-decisions.json`), and the gate still reports
  the open request (`e4-gate-claim.json`). The parent then runs the real probe,
  records EVD-4 (rung 3, receipt) through `node add`, and applies only the
  proposed `answers`/`supports` edges; the rung-6 boundary request stays open
  (`e4-gate-reconciled.json`).
- **Host ownership; no hooks or new general memory.** The rule's Trigger and
  Host ownership sections keep sessions, compaction, permissions, retries, and
  task queues with the host, add no memory layer, and use documented graph
  operations only. E6 (lines 1404–1416) finds no hook/memory artifact under the
  Ariadne skills and no worktree diff on seven upstream skills; the config
  header records no staged harness files.
- **Missing context and non-inheriting subagent evaluated, including an
  unsupported return.** E2 is the deliberately missing-context scenario
  (rules reloaded; unrecoverable reference blocks only dependent action). E4
  reconciles the labelled simulated unsupported return. One genuine fresh-agent
  observation was captured with `opencode run` and a deliberately
  under-specified prompt: the process read the Canonical Records, loaded the
  Ariadne skill, ran its own cross-process probe that falsified the convenient
  premise, recorded EVD-5 as `FALSIFIED`, and timed out mid-task; its
  placeholder receipt and incomplete invalidation are recorded in
  `evidence/delegation/live-subagent.md`. Neither the live nor the simulated
  return conferred graph authority automatically.
- **Configuration, versions, traces, graph outcomes, rationale preserved.**
  `commands.log` header records revision `3b70b07`, Node v26.3.1, git 2.34.1,
  CLI 0.2.0, plugin 1.2.3, and all rule/upstream digests; initial and final
  graphs are in `artifacts/*.GRAPH.jsonl`/`.STATE.yaml`; the action trace is
  the logged CLI invocations; transports and delegation artifacts are
  preserved; 110 PASS / 0 FAIL carry their rationale; `rerun-summary.log`
  records the independent rerun (110 PASS / 0 FAIL).
- **Same-session transfer, missing-reference recovery, parent reconciliation,
  reviewer independence demonstrated.** E1 leaves the workspace free of
  handoff/continuation files and writes no graph state; E2's missing reference
  pauses only dependent rounding while independent `src/log.mjs` continues;
  E4 records and refuses the unsupported proposal, then grounds the supported
  part with real evidence; the reviewer brief carries grounds and no verdict.

Also run: `npm run typecheck` (pass), both skill `example/check.mjs` checks
(pass), `npm run pack:smoke` (all smoke tests passed), and `npm test`. Three
full-suite runs produced 2, 4, and 3 failures respectively, all
spawn/timeout signatures under parallel load (built-executable spawn, 120s
pack smoke, migration scenario timeouts); every failing file passes in
isolation with the suite's 15s timeout (`status-isolated.log`,
`isolated-tests.log`), and the detail is recorded in
`evidence/test-suite-summary.log` rather than omitted.
