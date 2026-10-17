# 04 — How does challenge integrate with grilling rounds

Type: grilling

**Blocked by:** 01 — When must Ariadne challenge the user instead of proceeding; 02 — What form does a User Challenge take.

Status: resolved

## Question

Decide how User Challenge integrates with grilling interview rounds without breaking the interview: frontier discipline, which questions a challenge blocks, and which proceed independently.

## Context

- Builds on tickets 01 and 02 and the implemented `composition-grilling.md` (per-round grounds, questions depending on unresolved prerequisites stay outside the available frontier, independent questions proceed).
- The approved direction: an unsupported answer opens a linked clarification branch and blocks only dependent questions; user ownership of choices and the downstream skill's confirmation requirements stay intact.
- Open sub-questions: whether a challenge mid-round pauses the round or forks a branch while the round continues; how the interview resumes after the branch resolves; how to present challenge inside `grill-with-docs` without forking its decision tree.

## Answer

User accepted all three recommendations in live grilling rounds 1–2 (2026-09-24):

1. **Mid-round timing: fork, never pause.** At answer evaluation the challenge fires (grade-selected branch flavor per ticket 03); held questions leave the frontier via their `depends_on` edges; the round's remaining independent questions are asked in the same turn. If nothing independent remains, the round ends with the held set noted — frontier mechanics, not a pause. Grounds: `composition-answers.md` (hold dependents, independent continues), ticket 01 (UNK holds only dependents).
2. **grill-with-docs: the tree never forks.** The challenge renders inline in the round output as the template signal with branch links. On the docs side, independent settled decisions write to CONTEXT/ADR as usual; dependent decision nodes stay unfinalized — not written, not confirmed — until the branch resolves. Ticket 02's ownership guards hold throughout (no DEC locked during a challenge), so grill-with-docs confirmation requirements are intact, deferred only on held nodes.
3. **Resume = frontier mechanics, no separate procedure.** When a branch resolves and its grounds are persisted, held dependents re-enter the frontier automatically (release on supported/revision/alternative paths per ticket 03; unresolved stays held, no reminders). Before re-asking, dependents are re-grounded against the resolution: revision/alternative may reword them, supported keeps the original wording. No resume ritual, no re-confirmation of already-settled independent decisions, no re-asking completed rounds; if the user is engaged, returned questions may be asked in the same turn, otherwise they wait for the next natural round.

Implications: ticket 05 (implementation orders) reuses the fork-and-continue hold rule under "just do it" pressure; ticket 07 (acceptance) can observe challenge-in-interview as inline signal + branch links with the round continuing; ticket 06 (baseline) can trace per-round challenge behavior against these expectations.
