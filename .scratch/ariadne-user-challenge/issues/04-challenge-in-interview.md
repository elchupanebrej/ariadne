# 04 — How does challenge integrate with grilling rounds

Type: grilling

**Blocked by:** 01 — When must Ariadne challenge the user instead of proceeding; 02 — What form does a User Challenge take.

**Status:** ready-for-agent

## Question

Decide how User Challenge integrates with grilling interview rounds without breaking the interview: frontier discipline, which questions a challenge blocks, and which proceed independently.

## Context

- Builds on tickets 01 and 02 and the implemented `composition-grilling.md` (per-round grounds, questions depending on unresolved prerequisites stay outside the available frontier, independent questions proceed).
- The approved direction: an unsupported answer opens a linked clarification branch and blocks only dependent questions; user ownership of choices and the downstream skill's confirmation requirements stay intact.
- Open sub-questions: whether a challenge mid-round pauses the round or forks a branch while the round continues; how the interview resumes after the branch resolves; how to present challenge inside `grill-with-docs` without forking its decision tree.
