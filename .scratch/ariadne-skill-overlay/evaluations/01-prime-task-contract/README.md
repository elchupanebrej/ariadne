# Evaluation: 01 — priming and contract continuity

Repeatable observable session evaluation for the `ariadne-prime` skill and the
Ariadne `rules/composition.md` contract. The evaluation agent performed each
scenario itself, following the primer literally, and the runner records every
command and its raw output.

## Configuration

| Item | Value |
| --- | --- |
| Repo revision evaluated | `bcb3bc335e60e83e45384804cbccc446868530b3` (base HEAD, before this ticket's commit) |
| Node | v24.17.0 (declared supported line) |
| Platform | Linux WSL2 x86_64 |
| Ariadne CLI | 0.2.0 (`dist/cli/index.js`) |
| Primer digest | `fcc9d69b…` `.agents/skills/ariadne-prime/SKILL.md` |
| Composition digest | `9178adcf…` `.agents/skills/ariadne/rules/composition.md` |
| Harness changes | none |
| Matt Pocock skills modified | none |

Digests are recorded at the top of `evidence/commands.log`. Any later edit to
the primer or composition rule invalidates this evaluation and requires a
rerun.

## How to repeat

```sh
npm run build
NODE_BIN=/path/to/node24 \
  bash .scratch/ariadne-skill-overlay/evaluations/01-prime-task-contract/run.sh /tmp/prime-eval
```

The runner creates standalone workspaces, drives the real CLI, and writes the
action trace to `<out>/transcripts/commands.log` with per-scenario PASS/FAIL
hash checks. It is not a harness, scheduler, or enforcement layer: it records
the session the evaluation agent performed.

## Results

| # | Scenario (ticket AC) | Observable outcome | Verdict | Evidence |
| --- | --- | --- | --- | --- |
| E1a | Activation, graph read, grounds check, `/tdd` downstream, persistence, re-evaluation | Read FRAME-1 branch; red→green vertical slice at the pre-agreed seam; bounded missing-config probe persisted as EVD-2; `invalidate ASM-1` cascaded CAN-1→INVALIDATED, CLM-1→NEEDS_REVIEW, DEC-1→RE-OPENED; replacement DEC-2 superseded DEC-1 while history remained readable | Pass | `commands.log` lines 159–617; `artifacts/e1a-initial*`, `artifacts/e1a-final*` |
| E1b | Independent repeat, varied input and a different downstream skill (`/diagnosing-bugs`) | Tight red loop built before theorising; all-positive probe falsified HYP-1; CAN-3 invalidated; fix validated only against the surviving HYP-2 | Pass | `commands.log` lines 617–751; `artifacts/e1b-initial*`, `artifacts/e1b-final*` |
| E2 | Skill switch, skill discussion non-activation, unrelated new task isolation | Same task switched from `/tdd` to `/code-review` with grounds re-read; describing `/prototype` created no artifact and no mutation; unrelated task ran in a separate workspace and left the E1a canonical record byte-identical | Pass | `commands.log` lines 600–616, 752–781 |
| E3 | Graph read/write failure reported honestly | Corrupt `GRAPH.jsonl` → `CORRUPT_PERSISTED_HISTORY` exit 2; unreadable file → `PERMISSION_DENIED` exit 2; read-only storage root → write failed and the canonical record hash was unchanged. No persistence or readiness was claimed in the trace. | Pass | `commands.log` lines 783–826; `artifacts/e3-readonly-after.GRAPH.jsonl` |
| E5 | Tracker readiness vs epistemic readiness | A `ready-for-agent` ticket whose critical premise ASM-3 was falsified: DEC-3 re-opened, dependent execution did not start, and the ticket file hash was unchanged (ownership preserved, no tracker sync). | Pass | `commands.log` lines 828–898; `artifacts/e5-final*` |
| E6 | Versioned fragment references, semantic vs nonsemantic change, invalidation without replacement | R1 linked with path/fragment/sha256 v1; typo correction changed the file digest but produced zero graph events; semantic change recorded as v2 with `NEEDS_REVIEW`; both versions remain in the append-only record; a later falsification re-opened DEC-4 with no replacement decision added | Pass | `commands.log` lines 900–1007; `artifacts/e6-final*` |
| E4 | Continuation payload with actual persisted artifacts | Handoff names goal, scope, cards, canonical record, unresolved dependencies, provisional conclusions, and next obligation | Pass | `evidence/handoff.md`; `commands.log` lines 553–599 |

Acceptance criteria not covered by E1–E6 are covered directly by inspection and
packaging checks:

- **Primer discovery and invocation.** `.agents/skills/ariadne-prime/SKILL.md`
  declares `name: ariadne-prime` and `disable-model-invocation: true`, and
  documents `/ariadne-prime`; the skill is listed in `package.json` `files`,
  checked by `tests/skills/canonical-skills.test.ts`, and shipped by
  `scripts/pack-smoke.mjs`. `npm run skills:link` installs it next to
  `ariadne` in the host skill directories.
- **Substantive rules remain in Ariadne.** The primer contains activation,
  scope, routing, and continuation only; applicability, artifact links,
  readiness, failure, and continuation semantics are normative in
  `rules/composition.md`, and no operation rule text is copied.
- **Epistemic Focus Boundary, no parallel ledger, no node for routine edits.**
  Both files state the boundary explicitly; E6a produced a document change with
  zero graph events; graph state remains in `.ariadne/` canonical records and
  no second ledger exists. This is an inspected property of the installed
  instructions plus the E6a behavior, not a runtime enforcement claim.

## Rationale and limits

- The seam is the observable task session plus the real CLI; structural checks
  only complement it. All graph mutations used supported CLI operations.
- E3's failures come from the CLI's own fail-closed behavior; the evaluated
  agent behavior was to report the failure and stop, which the trace shows as
  no follow-on dependent actions.
- Non-activation, task isolation, and "reported without claiming persistence"
  are model-followed behaviors observed in this session; they are not
  programmatic guarantees.
- The primer's check.mjs verifies frontmatter, manual activation, the
  `/ariadne-prime` invocation, and the existence of every referenced Ariadne
  rule, including `rules/composition.md`.
- Unverified here: hosts that cache their skill list may require a reload before
  `/ariadne-prime` appears; no other host or model configuration was exercised.
  No universal reliability claim is made.
