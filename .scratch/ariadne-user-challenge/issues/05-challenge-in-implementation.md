# 05 — How does challenge apply to direct implementation orders

Type: grilling

**Blocked by:** 01 — When must Ariadne challenge the user instead of proceeding.

Status: resolved

## Question

Decide how User Challenge applies when the user request arrives as a direct implementation order ("just do it"): readiness check versus explicit user override, and where bounded risk acceptance fits.

## Context

- Builds on ticket 01 and the implemented `composition-implementation.md` (readiness checks before dependent implementation, bounded experiments as evidence gathering, falsified premises stop dependent work while independent work proceeds).
- The approved direction: unknown, falsified, or review-needed critical grounds prevent dependent final implementation unless a permissible bounded action is explicitly authorized under existing gates; explicit bounded risk acceptance can authorize reversible action with scope, conditions, and reconsideration triggers recorded.
- Open sub-questions: the exact words and record of an override (who authorized what, under which gates); whether "just do it" after a challenge is an override, a preference revision, or a new decision; how to refuse or bound an irreversible action without refusing the task.

## Answer

User accepted all four recommendations in live grilling rounds 1–2 (2026-09-24):

1. **No third exit.** From failed readiness there are exactly four exits: obtain evidence (`EVDREQ-*`/`EVD-*`), bounded risk acceptance (reversible actions only), requirement revision (hard-constraint conflicts only, by the owner), and suspension of the dependent step. A general "user override" mechanism does not exist: risk acceptance never relaxes hard requirements or raises provenance, insistence never clears a factual invalidation, and no DEC can lock against failed grounds (`composition-answers.md`, `composition-implementation.md`).
2. **Refusal is step-level, not task-level.** An irreversible dependent step is never performed; all independent grounded work continues; instead of the step: bounded experiment/spike as evidence gathering, conditional result, or the specific requirement-revision question to the owner; under Block the dependent step stays suspended with the challenge signal. Refusal means "not this step," never "not this task."
3. **Bare "just do it" after a challenge = insistence.** It escalates (Warning per ticket 02), records as a user statement, and clears neither invalidation nor Block (ticket 01). It is not a preference revision (preferences carry no grounds obligations), not a new DEC (cannot lock against failed grounds), and not an override (no third exit per 1). It enters a legitimate exit only through its elements: explicit requirement revision (owner revises/withdraws the conflicting requirement) or explicit bounded risk acceptance (scope, reversibility statement, conditions, reconsideration triggers).
4. **Record anatomy — no new record types.** Evidence → `EVDREQ-*`/`EVD-*` (`50-knowledge.md`: question, claim class, rung, verdict, receipt). Risk acceptance → the ticket 01 record (scope, reversibility, conditions, reconsideration triggers, `waive --by DEC-*` for the specific UNK); authorized by the user, gated on reversibility plus existing gates. Requirement revision → linked fragment + version (`composition.md`); authorized by the owner-user, gated on explicitness of the revision. Suspension → the challenge branch from ticket 03 stays open, dependents held via edges; authorizes nothing (absence of action). The challenge fact in implementation context is the same branch rendered through ticket 02's implementation wrapper (readiness check + blocked list); no implementation-specific record.

Implications: ticket 06 (baseline) can trace "just do it" scenarios against the insistence-classification expectation; ticket 07 (acceptance) uses step-level refusal and the four-exit inventory as observable criteria; the fog item on insistence escalation recording is covered by tickets 01/02/03 plus this answer except for repeated-insistence stacking depth.
