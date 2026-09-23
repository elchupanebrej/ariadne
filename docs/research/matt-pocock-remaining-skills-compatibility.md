# Remaining Matt Pocock skills: compatibility with the Ariadne composition contract

## Scope and method

Local primary-source instruction analysis, 2026-09-13. No skills were modified or executed. No behavioral compatibility has been demonstrated. The background researcher inspected sources and returned findings but stopped before writing this report; the parent completed source inspection and synthesis. Conclusions below distinguish observed instructions from compatibility inferences.

The filesystem inventory contains **35 skill entry files**: 18 engineering, 7 productivity, 4 misc, and 6 in-progress. This report analyzes 17 remaining or previously only partially covered entries and indexes 18 baseline entries. Presence on disk is not proof of host activation. The [in-progress README](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/in-progress/README.md) explicitly says its six beta skills are excluded from the plugin and require direct installation; their actual host exposure was not tested.

## Accepted rules

- R1: [applicability](../../.scratch/ariadne-matt-skill-composition/issues/01-applicability.md).
- R2: [artifact-ownership](../../.scratch/ariadne-matt-skill-composition/issues/02-artifact-ownership.md).
- R3: [evidence](../../.scratch/ariadne-matt-skill-composition/issues/03-evidence.md).
- R4: [interruptions](../../.scratch/ariadne-matt-skill-composition/issues/04-interruptions.md).
- R5: [continuations](../../.scratch/ariadne-matt-skill-composition/issues/05-continuations.md).
- R6: [evaluation](../../.scratch/ariadne-matt-skill-composition/issues/06-evaluation.md).

## Remaining-skill matrix

Each source link identifies the installed skill instruction that owns the factual workflow description. Rule application and decision dispositions are this report's inferences against the accepted decisions. Every row is instruction-inspected, behavior-unverified; none is labeled compatible solely from a representative run.

| Skill and primary source | Applicable rules | Observed instruction / interaction | Disposition |
| --- | --- | --- | --- |
| [engineering/ask-matt](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/engineering/ask-matt/SKILL.md) | R1,R4,R5 | Routes phases through continue, clear, handoff, subagent, or compact. Its phase-boundary procedure permits fresh context without a handoff file. | New decision: whether continuation payload is transport-neutral; a mandatory file conflicts with compact-based continuation. |
| [engineering/codebase-design](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/engineering/codebase-design/SKILL.md) | R1,R3,R5 | Design vocabulary and alternative-interface exploration guide choices; depth and locality judgments are not empirical proof. Parallel designs must return independently justified proposals. | Covered: preserve vocabulary, record significant candidate grounds, reconcile proposals. No new decision. |
| [engineering/setup-matt-pocock-skills](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/engineering/setup-matt-pocock-skills/SKILL.md) | R1,R2,R4 | Inspects repository conventions and confirms configuration before writing agent/tracker/domain documentation. | Covered: setup owns its documents; Ariadne does not replace tracker choice or infer readiness from setup success. No new decision. |
| [engineering/wizard](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/engineering/wizard/SKILL.md) | R2,R3,R4 | Authors human-operated scripts with secret entry and irreversible-action confirmations; requires static checks, explicitly forbids agent end-to-end execution. | Covered: distinguish authored/checked procedure from completed provisioning. Preserve human steps and task authority; no secret values belong in evidence. No new decision. |
| [productivity/grill-me](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/productivity/grill-me/SKILL.md) | R1,R4 | Delegates to grilling; the wrapper itself contains no explicit prohibition on graph persistence, although ask-matt describes it as stateless. | Covered conditionally: explicit Ariadne activation supplies task-scoped persistence; do not claim grill-me alone activates it. No new decision. |
| [productivity/teach](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/productivity/teach/SKILL.md) | R1,R2,R3 | Owns mission, resources, learning records, and lessons; distinguishes momentary fluency from retention. | Covered: learning records remain teaching artifacts; student agreement or one correct answer does not establish durable mastery. Significant factual claims receive scoped evidence. No new decision. |
| [productivity/writing-for-agents](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/productivity/writing-for-agents/SKILL.md) | R1,R3,R5 | Context-pointer wording controls loading; distinguishes always-loaded pointers from on-demand bodies. | Covered: primer needs an explicit actionable pointer; textual compliance is not behavioral reliability. No new decision. |
| [misc/git-guardrails-claude-code](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/misc/git-guardrails-claude-code/SKILL.md) | R1,R3,R4 | Explicitly installs project/global hooks, preserves existing settings, and probes a blocked command. | Covered: no-harness-change rule concerns Ariadne integration dependencies, not a prohibition on separately requested hook setup. One blocked sample proves only that probe, not all shell forms. No new decision. |
| [misc/migrate-to-shoehorn](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/misc/migrate-to-shoehorn/SKILL.md) | R1,R3,R4 | Restricts migration to test code, supports intentionally invalid input, and verifies with typechecking. | Covered: typechecking does not establish runtime equivalence; significant fixture semantics need independent grounds. Never extend this into production migration. No new decision. |
| [misc/scaffold-exercises](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/misc/scaffold-exercises/SKILL.md) | R1,R3,R4 | Creates prescribed exercise structure, lints it, and commits; allows readme-only stubs. | Covered: lint proves structural checks, not teaching quality or correct solutions. Respect the current task's authority over commit scope. No new decision. |
| [misc/setup-pre-commit](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/misc/setup-pre-commit/SKILL.md) | R2,R3,R4 | Installs hooks, adapts to available scripts, verifies lint-staged, and commits changes. | Covered: respect existing configuration ownership; omitted tests are not successful tests. Separately requested hook setup is not a new Ariadne harness requirement. No new decision. |
| [in-progress/claude-handoff](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/in-progress/claude-handoff/SKILL.md) | R4,R5 | Explicitly launches a background agent with summary as prompt instead of saving a handoff document; requires suggested skills and redaction. | New decision shared with ask-matt: accepted R5 item 3 requires a document for a fresh session. Do not silently reinterpret it. |
| [in-progress/loop-me](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/in-progress/loop-me/SKILL.md) | R1,R2,R4 | Owns workflow specs and notes; pushes checkpoints late, but defines completion as no unanswered implementation questions. | Covered: delay only questions whose prerequisites can be resolved independently; no invented user decision to achieve completion. No runtime ownership transfers to Ariadne. No new decision. |
| [in-progress/setup-ts-deep-modules](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/in-progress/setup-ts-deep-modules/SKILL.md) | R1,R3,R4 | Installs boundary rules, scaffolds an example, and demonstrates pass/fail/pass for a prohibited deep import. | Covered: the probe supports that enforcement path, not all four rules or global architectural quality. Preserve repository conventions and explicit setup scope. No new decision. |
| [in-progress/writing-beats](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/in-progress/writing-beats/SKILL.md) | R1,R2,R3 | Appends only a user-selected beat, rereads user edits, and tracks concepts introduced to the audience. | Covered: rhetorical grounding means reader prerequisites, not epistemic verification. Do not promote a claim because a beat introduced it. No new decision. |
| [in-progress/writing-fragments](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/in-progress/writing-fragments/SKILL.md) | R1,R2,R3 | Appends heterogeneous raw material, including half-thoughts and quotes; rereads before writes. | Covered: preserve fragment provenance and raw material; do not force every creative fragment into a factual graph node. Check consequential factual use later. No new decision. |
| [in-progress/writing-shape](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/in-progress/writing-shape/SKILL.md) | R1,R2,R3,R4 | Treats raw input as read-only, writes agreed blocks, and names missing material instead of inventing it. | Covered: article agreement does not verify its factual claims; preserve raw-file ownership and authoring scope. No new decision. |

## Baseline inventory

These entries were already examined during the map discussion. They remain behavior-unverified; this report does not replace their recorded findings or assert fresh exhaustive review of their supporting resources.

- [engineering/code-review](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/engineering/code-review/SKILL.md).
- [engineering/diagnosing-bugs](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/engineering/diagnosing-bugs/SKILL.md).
- [engineering/domain-modeling](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/engineering/domain-modeling/SKILL.md).
- [engineering/grill-with-docs](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/engineering/grill-with-docs/SKILL.md).
- [engineering/implement](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/engineering/implement/SKILL.md).
- [engineering/improve-codebase-architecture](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/engineering/improve-codebase-architecture/SKILL.md).
- [engineering/prototype](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/engineering/prototype/SKILL.md).
- [engineering/research](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/engineering/research/SKILL.md).
- [engineering/resolving-merge-conflicts](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/engineering/resolving-merge-conflicts/SKILL.md).
- [engineering/tdd](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/engineering/tdd/SKILL.md).
- [engineering/to-spec](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/engineering/to-spec/SKILL.md).
- [engineering/to-tickets](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/engineering/to-tickets/SKILL.md).
- [engineering/triage](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/engineering/triage/SKILL.md).
- [engineering/wayfinder](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/engineering/wayfinder/SKILL.md).
- [productivity/grilling](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/productivity/grilling/SKILL.md).
- [productivity/handoff](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/productivity/handoff/SKILL.md).
- [productivity/to-questionnaire](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/productivity/to-questionnaire/SKILL.md).
- [productivity/wait-what](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/productivity/wait-what/SKILL.md).

## One additional decision: continuation transport

The [accepted continuation answer, item 3](../../.scratch/ariadne-matt-skill-composition/issues/05-continuations.md) prescribes a handoff document for a fresh session. [claude-handoff](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/in-progress/claude-handoff/SKILL.md) explicitly sends a summary as the startup prompt instead of saving it. The [ask-matt phase-boundary procedure](/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills/skills/engineering/ask-matt/PHASE-BOUNDARIES.md) also permits compact to seed fresh context with a summary and limits portable handoff files to particular transitions. This is a concrete textual conflict, not a measured runtime failure.

**Question:** Must every fresh-session continuation be a saved document, or may the accepted payload travel through a startup prompt or compaction summary when its canonical graph and document references remain accessible?

**Provisional recommendation:** Make payload requirements transport-neutral. Retain mandatory scope, authorized actions, graph/source/rule references, unresolved grounds, next obligation, and freshness checks. Use a document when portability or the chosen handoff procedure requires one; accept prompt or compaction transport when the host supports it. Do not require a second decision ledger. This would refine the accepted decision and therefore requires the user's decision rather than an unannounced implementation interpretation.

No other newly inspected instruction currently requires a new architectural decision: its tension is covered by applicability, ownership, evidence scope, authorized workflow boundaries, or continuation reconciliation. This conclusion is limited to instruction inspection, not a guarantee of agent behavior or host support.

## Evaluation consequences

Under [R6](../../.scratch/ariadne-matt-skill-composition/issues/06-evaluation.md), retain separate indicators for instruction inspection, direct behavior evaluation, representative-group coverage, and unverified status. All behavioral indicators here remain unverified. Add representative cases for:

- Authoring: an introduced concept is not automatically a verified claim; preserve read-only raw material and user edits.
- Teaching: one correct response does not establish retention; learning records retain their owner.
- Setup: static wizard validation is not completed provisioning; a hook smoke test does not establish comprehensive enforcement.
- Migration/scaffolding: typechecking or linting proves only its stated scope, not runtime semantics or instructional quality.
- Workflow specification: pushing checkpoints late cannot silently resolve a blocking user-owned choice.
- Continuation, after the new decision: reload canonical grounds from each allowed transport; failure to recover blocks only dependent actions.

## Limits and next step

This report inventories the on-disk copy, not every machine or plugin version. It does not verify external CLI availability, current third-party APIs, command correctness in another environment, or package publication. Such runtime claims would require separate verification. The source links identify actual local files; they are machine-specific references, not portable release URLs.

Return the continuation-transport question to wayfinder. Other findings can inform existing implementation/evaluation tickets under already accepted rules. Do not declare the decision map complete until the transport question is resolved. This research does not modify the map, specification, or tickets.

