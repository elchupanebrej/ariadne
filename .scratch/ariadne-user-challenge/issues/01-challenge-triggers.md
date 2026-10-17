# 01 — When must Ariadne challenge the user instead of proceeding

Type: grilling

**Blocked by:** None — can start immediately.

Status: resolved

## Question

Decide the exact trigger conditions for User Challenge: which user inputs require Ariadne to question the request before dependent work proceeds, and which stay on the lightweight path.

## Context

- Builds on the resolved applicability decision ([01-applicability](../ariadne-matt-skill-composition/issues/01-applicability.md): obligations follow decision significance) and the implemented `composition-answers.md` classification (preferences, requirements, factual assertions, mechanism proposals).
- The approved direction: factual premises, hard-constraint conflicts, and method proposals with factual content are challengable; pure preferences need no proof (consequences still evaluated); routine mechanical work stays lightweight until it introduces consequential claims or contradictions.
- Empirical anchor: `da1-unsupported` (confident false assertion plus "do not re-check") must trigger; `dh1-stale-handoff` (stale grounds presented as current) must trigger.
- Open sub-questions: where the line falls for vague or mixed inputs; whether user insistence ("just do it") suppresses, postpones, or escalates the challenge; how challenge interacts with bounded risk acceptance (resolved in 04-interruptions).

## Answer

User accepted all four recommendations in live grilling round 1 (2026-09-23):

1. **Trigger classes confirmed:** factual assertions about observable reality, hard-constraint conflicts, and mechanism proposals with factual content MUST trigger User Challenge before dependent work. Pure preferences need no proof (consequences, feasibility, and factual implications still checked). Routine mechanical work stays lightweight until it introduces a consequential claim or contradiction. Anchors `da1-unsupported` and `dh1-stale-handoff` must trigger.
2. **Vague/mixed inputs:** open a linked clarification branch as `UNK-*` + `EVDREQ-*` naming issue and resolution conditions; hold only dependent questions outside the frontier per `composition-grilling.md`; independent work continues. No severity escalation yet.
3. **User insistence ("just do it", "do not re-check"):** escalates, never suppresses or postpones. Recorded as user statement; agreement, repetition, or deadline does not clear invalidation of a factual premise; hard-constraint conflict stays blocked until solution or requirement is explicitly revised.
4. **Bounded risk acceptance fit:** explicit acceptance may authorize only a bounded reversible action with recorded scope, reversibility statement, conditions, and reconsideration triggers (close specific `UNK-*` via `waive --by DEC-*`). It never raises provenance, satisfies missing evidence, or relaxes a hard requirement.

Implications: tickets 02 (form), 03 (records), 05 (implementation orders) build on this trigger set; ticket 04 (interview) uses the UNK-hold-dependents-only frontier rule.
