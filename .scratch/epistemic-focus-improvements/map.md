# Epistemic Focus Improvements: Candidate Task Tree

This candidate tree predates the Wayfinding decisions. The selected route is
already specified and delivered in
[Source-Bound Evidence Freshness and Minimal Codex Pilot](../source-bound-evidence-freshness/spec.md).
Its implementation tickets and pilot/evaluation artifacts are maintained with
that spec. This tree is historical input, not an implementation frontier.

## Delivered by the selected route

- Source-bound evidence freshness and read-only obligations (`06`), delivered
  by source-bound freshness issues 01–04.
- The controlled agent-behaviour evaluation (`03`), delivered by
  source-bound freshness issue 06. The result is null and its traces and
  limitations are retained.
- The Codex onboarding recipe and bounded host pilot (`04`, `11`), delivered
  by source-bound freshness issue 05. TUI-specific and full in-Codex execution
  limits remain documented.

These older candidates are `wontfix` as separate tickets. Their outcomes and
superseding artifacts are recorded in their issue files.

## Promoted to dedicated specifications

- Bounded resume briefing (`05`), promoted to [Bounded Resume Briefing](../bounded-resume-briefing/spec.md) with implementation issues 01–03.
- Decision/support delta (`08`), promoted to [Decision/Support Delta](../decision-support-delta/spec.md) with implementation issues 06–09.
- Claim/evidence coverage (`09`), promoted to [Claim/Evidence Coverage](../claim-evidence-coverage/spec.md) with implementation issues 01–03.

## Unselected candidates

The following remain `needs-triage` for possible future route selection:

- A public falsification demonstration (`02`). The selected pilot demonstrates
  changed-source confirmation and recovery, but not this candidate's public
  falsification example linked from the introduction.
- A general read-only doctor (`07`). Existing commands cover only parts of its
  diagnostic scope.
- Validated learning projection (`10`).

## Remaining dependency

Issue 10 depends on issue 08. The old dependencies for issues 03 and 11 are
closed with their superseding evaluation and pilot work.

## Frontier

There is no implementation frontier in this candidate backlog. Do not implement
from these issue files directly. Select a future route first, then create its
specification and canonical implementation tickets.
