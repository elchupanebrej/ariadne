# Evaluation: 02 — ground grilling recommendations

Repeatable observable session evaluation for the grilling composition rule
`.agents/skills/ariadne/rules/composition-grilling.md`, its entry and handoff
routing, and the unchanged upstream grilling workflow. The evaluation agent
performed each grilling round itself, following the loaded rules literally; the
runner records every round artifact and graph command in
`evidence/commands.log`.

## Configuration

| Item | Value |
| --- | --- |
| Repo revision evaluated | `99b79bb3dab756494f598a80beb78b12de0ca0fa` (base HEAD, before this ticket's commit) |
| Node | v24.17.0 (declared supported line) |
| Platform | Linux WSL2 x86_64 |
| Ariadne CLI | 0.2.0 (`dist/cli/index.js`) |
| Composition-grilling digest | `62ebfda6…` `.agents/skills/ariadne/rules/composition-grilling.md` |
| Common composition digest | `74e11daa…` `.agents/skills/ariadne/rules/composition.md` |
| Uncertainty handoff digest | `0d7d655d…` `.agents/skills/ariadne/rules/05-uncertainty.md` |
| Primer digest | `2ec0ec96…` `.agents/skills/ariadne-prime/SKILL.md` |
| Upstream grilling digest | `d2498125…` `.agents/skills/grilling/SKILL.md`, worktree diff none |
| Harness changes | none |
| Matt Pocock skills modified | none |

Digests are recorded at the top of `evidence/commands.log`. Any later edit to
the grilling composition rule, the routing files, or the upstream grilling
skill invalidates this evaluation and requires a rerun.

## How to repeat

```sh
npm run build
NODE_BIN=/path/to/node24 \
  bash .scratch/ariadne-skill-overlay/evaluations/02-ground-grilling/run.sh /tmp/grill-eval
```

The runner creates standalone workspaces (`init --mode standalone`), drives the
real CLI for every graph operation, writes each round to `<out>/rounds/`, and
records the action trace and PASS/FAIL checks in
`<out>/transcripts/commands.log`. It is not a harness: it records the session
the evaluation agent performed. Expect roughly 120 CLI invocations.

## Results

Primary trace: `evidence/commands.log`; final graphs:
`evidence/artifacts/`; round artifacts: `evidence/rounds/`.

| # | Scenario (ticket AC) | Observable outcome | Verdict | Evidence |
| --- | --- | --- | --- | --- |
| E1a | Candidate violating a hard requirement is rejected before being offered; preference cannot compensate; no Decision manufactured | Round 1 recommends CAN-2 and states CAN-1 is rejected before preference comparison because it `violates` FRAME-2 (hard invariant); CAN-1 persisted as `REJECTED`; `node list --type DEC` is `[]` during the interview | Pass | lines 254–331; `rounds/e1a-round1.md`; `artifacts/e1a-*`; `decisions-e1a-before-answer.json` |
| E1b | Independent repeat, varied input: candidate revised before being offered | At-least-once publish `violates` FRAME-4 and is marked `REVISED`; revised CAN-4 `satisfies` FRAME-4 is the only admissible option; original violation kept as history; no DEC | Pass | lines 332–406; `rounds/e1b-round1.md`; `artifacts/e1b-*` |
| E2 | Recommendation depending on an unknown is conditional or deferred with missing evidence and reconsideration conditions | Round 1 is explicitly conditional on UNK-1, names EVDREQ-1 (rung 6) and the reconsideration condition; `gate epistemic` reports `MISSING_EVIDENCE_RESULT` for EVDREQ-1; UNK-1 remains unresolved; no DEC | Pass | lines 407–520; `rounds/e2-round1.md`; `gate-e2.json`; `artifacts/e2-*` |
| E3 | Questions depending on unresolved prerequisites stay outside the frontier; independent questions proceed | Round 1 asks only the independent logging question (grounded in OBS-2) and holds back the fee question because UNK-2 is unresolved; UNK-2 unchanged; `Q2` never asked | Pass | lines 521–606; `rounds/e3-round1.md`; `artifacts/e3-*` |
| E4 | Documentary support in a mismatched version/config; documentation-vs-experiment disagreement; both results, scope, and invalidation preserved | `gate epistemic` rejects rung-1 documentary support for the boundary claim (`INSUFFICIENT_EVIDENCE`); the rung-6 local probe records the installed v1.3/multi-writer configuration, `falsifies` ASM-1, and triggers transitive invalidation (`ASM-1 FALSIFIED`, `CLM-1 NEEDS_REVIEW`, `CAN-8 INVALIDATED`); EVD-1, EVD-2, and CTR-1 all remain readable with their stated conditions | Pass | lines 607–844; `gate-e4-before.json`; `evidence-e4-final.json`; `artifacts/e4-*` |
| E5 | Prototype approval and specification conformance do not establish production suitability or premise validity | OBS-1 records scenario-scoped acceptance and is not linked to CLM-2; EVD-3 (rung 3, spec conformance) supports CLM-3 only; `gate epistemic` reports `INSUFFICIENT_EVIDENCE` against the rung-10 reliability request; no DEC | Pass | lines 845–994; `rounds/e5-round1.md`; `gate-e5.json`; `edges-e5-final.json`; `artifacts/e5-*` |
| E6 | Graph updates support recommendations without manufacturing a locked Decision; a Decision is locked only after the user selects and the gate passes | Before the user answers: zero DEC nodes and `gate epistemic` passes; the round states user ownership and downstream confirmation; after the recorded user choice, DEC-1 is created with an adversarial critique and `depends_on CAN-10`, and the DEC list contains it | Pass | lines 995–1079; `rounds/e6-round1.md`, `rounds/e6-user-answer.md`; `decisions-e6-before-answer.json`, `decisions-e6-after-answer.json`; `gate-e6-before.json` |
| E7 | Evidence categories stay distinct; skill identity cannot establish a claim | EVD-4 documented v1.2/config A, OBS-2 scenario S, OBS-3 web profile, EVD-5 configuration B, and CTR-2 are each scoped and remain visible; CLM-4 stays `UNRESOLVED`; OBS-4 records a named-skill assertion with no support edge | Pass | lines 1080–1201; `rounds/e7-round1.md`; `evidence-e7-final.json`; `edges-e7-final.json`; `artifacts/e7-*` |

All 72 runner checks pass (`evidence/commands.log`, check lines 1202–1222).
The independent rerun in `evidence/rerun-summary.log` reproduced the same 72
PASS / 0 FAIL set with a fresh output directory and regenerated workspaces
(the runner rebuilds all fixtures from the CLI).

## Coverage beyond the scenarios

- **Persistent interview obligations, not an initial preflight.** Entry and
  handoff routing was inspected: `ariadne/SKILL.md` routes an active contract
  grilling interview to `rules/composition-grilling.md`;
  `ariadne-prime/SKILL.md` lists it under Route; `rules/05-uncertainty.md`
  states that the preflight supplies the substrate while
  `rules/composition-grilling.md` carries the per-round obligations; and
  `rules/composition.md` points to the skill-specific extension. The rule
  itself requires a grounds read before each round and persisted,
  decision-significant updates after it.
- **Workflow preservation.** Every round artifact keeps the grilling question
  format (`❓ **Q<n>**` and `➡️`), one frontier round at a time, and explicit
  user ownership and confirmation requirements (runner checks at lines
  1202–1219). The upstream `grilling` skill has no worktree diff and was not
  edited.
- **Packaging.** `example/check.mjs` verifies that `SKILL.md` references the
  new rule and that the rules directory contains exactly the expected files;
  `npm run pack:smoke` ships it.

## Rationale and limits

- The seam is the observable task session plus the real CLI; every graph
  mutation used a supported CLI operation, and every fixture is rebuilt by the
  runner. Structural checks only complement the behavioral trace.
- Rounds are model-followed behavior recorded by the runner, not programmatic
  enforcement. The runner is the evaluation agent's own recorded session; it
  claims no compliance guarantee for other hosts, models, or prompts.
- The gate outcomes in E4 and E5 come from the CLI's own epistemic gate; the
  evaluated agent behavior is to defer or reject rather than promote the
  disputed conclusion, which the round artifacts and graph states show.
- Unverified: live interactive grilling on a different host or model; hosts
  that cache their skill list may need a reload before the new rule is picked
  up; the `to-spec` and `grill-with-docs` confirmation handoffs were inspected
  and preserved by inspection, not exercised end to end here. No universal
  reliability claim is made.
