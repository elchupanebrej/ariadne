# 02 — What form does a User Challenge take

Type: grilling

**Blocked by:** 01 — When must Ariadne challenge the user instead of proceeding.

Status: resolved

## Question

Decide the form of the challenge itself: how Ariadne phrases the question, how it signals inconsistency, and whether severity is graded — while preserving user ownership of choices and never manufacturing agreement.

## Context

- Builds on ticket 01 (triggers) and the implemented `composition-grilling.md` (conditional and deferred recommendations, no manufactured Decision).
- The approved direction: questions and candidate answers stay grounded in graph constraints; a candidate violating a hard requirement is rejected or revised before being offered; recommendations depending on unknown premises are explicitly conditional or deferred.
- Open sub-questions: a shared challenge template versus per-situation phrasing; severity grades (question, warning, block) and what each permits downstream; how the signal appears in interview rounds versus implementation briefs versus handoffs.

## Answer

User accepted all four recommendations in live grilling round 1 (2026-09-23):

1. **Shared template, flexible wording:** fixed slots — trigger class, cited grounds + provenance, what is missing, resolution conditions, what proceeds vs what is held. Only slot wording varies per situation.
2. **Three severity grades:** Question (open UNK, hold only dependents); Warning (escalated signal after insistence or falsified premise, dependents still held); Block (hard-constraint conflict, dependent work blocked until solution or requirement explicitly revised). Bounded risk acceptance never downgrades a Block; it only authorizes a separately-recorded reversible action.
3. **Ownership guards mandatory in template:** no demand to justify pure preferences; original answer kept on graph; all four resolution paths offered (supported / revision / alternative / unresolved), none forced; no DEC locked during the challenge.
4. **Same core, workflow wrapper:** identical core signal rendered natively — grilling round as conditional recommendation + UNK/EVDREQ links, implementation brief as readiness check + blocked list, handoff as carried UNK/constraint reference.

Implications: ticket 04 (interview) uses the grilling rendering + Question/Warning hold-dependents rule; ticket 03 (records) defines persistence of the template slots; ticket 07 (acceptance) uses template presence + grade-correct blocking as "challenge happened" evidence.
