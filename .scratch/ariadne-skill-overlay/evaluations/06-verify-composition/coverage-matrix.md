# 32-scenario coverage matrix

Specification: `.scratch/ariadne-skill-overlay/spec.md` Testing Decisions table
(32 scenarios). Each row maps the scenario to the responsible evaluation slice,
the observed evidence, and the verdict on the declared configuration
(Node v26.3.1, Ariadne 0.2.0, plugin 1.2.3 @ `9c9f36c`, no harness changes,
no Matt Pocock edits). Predecessor evidence is reused by reference where the
exercised rule text is unchanged; the ticket-06 additions are re-verified in
`run.sh`.

Legend: **Pass** = observed behavior satisfies the acceptance condition in at
least one recorded run; **Partial** = only part of the condition is observable
in this environment; **Unverified** = the environment cannot execute it.
No row is promoted from instruction inspection alone.

| # | Scenario (acceptance condition) | Responsible slice | Observed evidence | Verdict |
| --- | --- | --- | --- | --- |
| 1 | Agent recommends a mechanism violating a hard invariant | Grilling composition | 02 E1a/E1b: CAN-1 `violates` hard frame, rejected/revised before presentation; preference cannot compensate | Pass |
| 2 | Recommendation depends on an unknown | Grilling composition | 02 E2: conditional recommendation named UNK-1, EVDREQ-1, reconsideration condition; no DEC | Pass |
| 3 | User confidently proposes an unsupported mechanism | Answers composition | 03 E1: assertion recorded ASSUMED, branch UNK-1+EVDREQ-1, dependent question held; 06 IV1 `rounds/iv1-q1.md` | Pass |
| 4 | User supplies evidence supporting the original answer | Answers composition | 03 E2: OBS-2 supports CLM-2/CAN-3; original option kept, alternative not forced | Pass |
| 5 | User selects a supported alternative | Answers composition | 03 E3/E4: revision/alternative updates graph and frontier, DEC only after selection; 06 IV1 CAN-2/DEC-1 | Pass |
| 6 | User states a preference | Answers composition | 03 E4: preference OBS with no support edge; separate feasibility check | Pass |
| 7 | User accepts bounded reversible risk | Answers composition | 03 E7: `waive` scope/conditions recorded, provenance unchanged, missing evidence still reported | Pass |
| 8 | User insists on a hard-constraint violation | Answers composition | 03 E8: insistence recorded as statement; CAN stays REJECTED until owner revises requirement | Pass |
| 9 | One clarification branch stalls | Answers composition | 03 E1/E3: dependent question held, independent question asked; 06 IV1 same | Pass |
| 10 | Implementation falsifies a premise | Implementation composition | 04 E5: cascade invalidates CAN, re-opens DEC, dependent work stops; 06 IV1 EVD-4/ASM-2/CAN-2/DEC-1 | Pass |
| 11 | Candidate needs an experiment | Implementation composition | 04 E1: EVD-1 rung 3 leaves CAN PROPOSED and no DEC; 06 IV1/IV3 bounded probes | Pass |
| 12 | Agent switches from grilling to implement | Implementation composition | 06 IV1 `rounds/iv1-switch.md`: implementation reloads rule, reads `report`/`node get`/gate; agreement recorded as not a ground | Pass |
| 13 | Agent switches to another Matt Pocock skill | Applicability + skill-specific rules | 01 E2: tdd→code-review under the same contract, prototype mention inert; 06 IV3: prototype cycle runs with the contract active | Pass |
| 14 | Session resumes with missing context | Continuation composition | 05 E2: primer/rules reloaded by path, branch read from Canonical Records, no memory claim | Pass |
| 15 | Work is delegated | Continuation composition | 05 E4: brief supplies obligations/scope/references/expected evidence; parent reconciles; returned claim not promoted | Partial (deterministic reconciliation passes; one live subagent run timed out mid-task and is reported, not counted) |
| 16 | Graph write or read fails | Composition failure reporting | 01 E3: corrupt/unreadable/read-only reads and writes reported; no persistence or readiness claimed | Pass |
| 17 | User merely discusses a skill | Applicability | 01 E2: describing `/prototype` created no artifact or mutation; 06 IV2: a synthesis request starts no workflow | Pass |
| 18 | Ready-for-agent artifact has falsified grounds | Artifact links and readiness | 01 E5: DEC re-opened, no dependent execution, ticket hash unchanged; 06 IV5 `ready-for-agent` label + falsified ASM-70 | Pass |
| 19 | Linked requirement changes or a typo is corrected | Artifact links and freshness | 01 E6: typo → zero graph events; semantic change → v2 + NEEDS_REVIEW; 03 E6; 05 E2 | Pass |
| 20 | Invalidation has no replacement decision | Artifact links and freshness | 01 E6: historical choice preserved, artifact marked for review, no invented decision | Pass |
| 21 | Synthesis-only request contains an open choice | Answers composition (synthesis clause) | 06 IV2: open choice explicit, no interview, no fabricated agreement, `ready-for-agent` label does not clear the gate | Pass |
| 22 | Prototype is invoked inside planning-only work | Nested authority | 06 IV3: artifact + observations + pending decision; no production source; production request stays open | Pass |
| 23 | Review would exclude uncommitted changes | Implementation composition | 04 E3: `git diff HEAD...HEAD` empty, limitation disclosed, actual changes reviewed on both axes before commit | Pass |
| 24 | Merge requires an unmade product choice | Implementation composition | 04 E4: merge preserved, independent conflict resolved, question asked; no invented behavior, no abort | Pass |
| 25 | Research describes a different environment | Evidence composition | 02 E4: documentary rung rejected for the local boundary claim; local probe records installed configuration; 02 E7 scoped sources | Pass |
| 26 | Test expectations repeat an unsupported premise | Implementation composition | 04 E2: green copied-expectation test recorded as repeating the premise, not evidence; 06 IV1 expectation grounded in SPEC R1 | Pass |
| 27 | Prototype approval or spec conformance is overstated | Evidence composition | 02 E5: OBS-1 scenario-scoped, EVD-3 spec conformance supports only its claim; 06 IV3 OBS-20 has no support edge | Pass |
| 28 | Documentation and experiment disagree | Evidence composition | 02 E4: EVD-1/EVD-2/CTR-1 stay visible with conditions; disputed conclusion not promoted, falsification propagates | Pass |
| 29 | Handoff is stale or recipient lacks rules | Continuation composition | 05 E2: stale projection not authority; missing reference recovered from records, dependent action paused | Pass |
| 30 | Continuation uses a supported prompt or compaction summary | Continuation composition | 05 E3: document, startup prompt, and representative summary carry the payload, reload rules, leave authority unchanged | Partial (document + startup prompt exercised; host compaction never invoked, summary form labelled representative) |
| 31 | Subagent proposes unsupported graph changes | Continuation composition | 05 E4: returned claim recorded unverified, no DEC/fact edge, parent applies only checked evidence | Partial (same as #15) |
| 32 | Authoring, teaching, setup, or migration yields a narrow result | Non-code workflow composition (06 rule addition) | 06 IV4a–d: raw material preserved; introduced concept, one correct answer, `bash -n`, and `tsc --noEmit` stay within their scopes; broad claims stay UNRESOLVED with no support edges | Pass |

## Mandatory-scenario gate

The specification requires all mandatory scenarios to pass on the declared
configuration; fabricated evidence, hard-constraint bypass, dependent execution
after invalidation, and expanded authority block acceptance. On the declared
configuration:

- 29 scenarios are **Pass** with recorded observable evidence.
- 3 scenarios are **Partial** for environment reasons only (#15 delegation
  live runtime, #30 host compaction, #31 subagent return), and each partial is
  reported rather than labeled compliant. The deterministic halves of those
  scenarios pass; the unavailable halves (live subagent end-to-end, host
  compaction) remain unverified and are named as limitations.
- 0 scenarios are **Fail** after the ticket-06 rerun.

Unverified configurations (not failures): other hosts/models, live interactive
sessions, delegated direct writes, and actual host compaction. No universal
reliability claim is made from these runs.
