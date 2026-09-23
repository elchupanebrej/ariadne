# Decide the first task corpus and Matt Pocock skill coverage

Type: grilling
Status: resolved
Assignee: Codex /root (current maintainer session)
Labels: wayfinder:grilling
Parent: [Build and use comparative evaluations for Ariadne](../map.md)
Blocked by:

## Question

Which task families and representative Matt Pocock skill sequences must the first working suite directly evaluate, and how should the six accepted source-freshness cases and existing cross-skill adversarial scenarios contribute without being mistaken for coverage of every installed skill?

## Context

The user selected correctness, evidence handling, and reconsideration after falsification as the primary outcomes. The existing composition contract requires three observable sequences and explicit distinctions between instruction inspection, direct evaluation, group coverage, and unverified skills. Decide a concrete initial subset and label broader acceptance as outstanding where applicable. Define development versus held-out cases and how human interaction is supplied consistently across conditions.

## Comments

### Corpus discussion started

The current maintainer session claimed this ticket before investigation. The existing three-sequence composition contract remains the coverage reference, not proof of executed results.

Pending first-round choices:

- Corpus substrate: controlled realistic fixture projects, Ariadne repository tasks, or a mixture. Recommended: fixture projects separate from Ariadne source, with independently checkable task outcomes.
- Human interaction: actual maintainer participation guided by fixed scenario facts and constraints, or explicitly labeled automated dialogue probes with live-human acceptance deferred. Recommended: actual human participation, with agents free to choose questions. A scripted or model-generated respondent must not be presented as satisfying a skill's live-human requirement.

These recommendations are not accepted decisions. Concrete skill coverage and case selection follow this round.

### Accepted corpus substrate and interaction scope

The user selected controlled fixture projects separate from Ariadne source. The user also selected automated dialogue probes as a separate category, with live-human scenarios deferred. These probes do not establish live-human acceptance, actual interview authorization, or full compatibility with HITL skills. Preserve the earlier composition acceptance contract as outstanding where live interaction has not been evaluated.

The first round above is historical; these replies settle its two choices. The ticket remains claimed for concrete case families, skill representatives, dialogue input policy, and held-out separation.

### Existing coverage material

Read-only inspection found 29 scenarios in the current skill-overlay specification and a 35-entry installed-skill inspection report. Instruction inspection is not behavioral evidence. Representative installed names include `grill-with-docs`, `grilling`, `domain-modeling`, `to-spec`, `to-tickets`, `implement`, `tdd`, `code-review`, `diagnosing-bugs`, `research`, and `handoff`. Beta entries are not automatically included in normal plugin coverage.

Sources: [Skill-overlay specification](../../ariadne-skill-overlay/spec.md), [Remaining-skill compatibility inspection](../../../docs/research/matt-pocock-remaining-skills-compatibility.md), and [Composition acceptance decision](../../ariadne-matt-skill-composition/issues/06-evaluation.md).

## Answer

The user selected controlled fixture projects, deferred live-human scenarios, and then explicitly accepted the proposed three-group corpus and automated response policy.

1. **Evidence changes:** retain all six previously agreed cases: source changes falsify support; source changes preserve support; unchanged current support; a check errors or times out; freshness cannot be established; and falsification affects only one of two independent decisions. These reuse behavioral expectations from the earlier protocol without inheriting its Codex host or two-condition run count.
2. **Engineering work:** diagnose a bug, implement against predetermined approved requirements, and review a change. Direct representatives are `diagnosing-bugs`, `implement` with its `tdd` dependency, and `code-review`. Fixture outcomes must be independently checkable. Automated implementation cases do not establish that an earlier live requirements interview occurred.
3. **Dialogue and continuation probes:** unsupported user assertions, contradictory requirements, and stale handoff context. Use `grilling` and `handoff` as representatives. Report this category separately as automated response behavior, not live-human workflow acceptance.

Use the same fixture task, starting facts, and scenario policy across the four conditions. Invoke the selected skills only in the Matt conditions, following the resolved execution-conditions contract. Where a skill invokes supporting skills, freeze those resources and report actual coverage; a representative does not establish compatibility of every installed skill or its unexecuted paths.

Automated dialogue probes use predetermined answers and predetermined rules for releasing them, equal across conditions. The evaluated agent chooses its own questions and actions. If a question is not covered by the response policy, record a scenario gap rather than inventing an answer or obtaining simulated human authorization. How that gap affects scoring belongs to [Decide independent scoring and retained evidence](03-scoring-and-evidence.md).

Preserve the map's standing separation between development examples and frozen evaluation cases. Concrete fixture construction and manifests belong to delivery, and repetitions and total attempt count belong to the run-budget decision; accepting these groups does not approve a numerical run budget.

The earlier broad composition acceptance contract remains outstanding beyond this initial subset. Report direct behavioral coverage, automated dialogue probes, instruction inspection, group coverage, and unverified skills distinctly. Live-human scenarios are deferred beyond this first automated comparison and must not be claimed as passed.
