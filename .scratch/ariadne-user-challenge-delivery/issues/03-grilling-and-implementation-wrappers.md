# 03: Grilling and Implementation Workflow Wrappers

**What to build:** The Challenge Wrappers for interview grilling (`grill-me`, `grill-with-docs`) and direct implementation (`implement`, `tdd`). During grilling, an unsupported user answer immediately forks a clarification branch while the round continues with remaining independent questions, and `grill-with-docs` defers unfinalized dependent decision nodes without forking the document tree. During implementation, readiness checks enforce step-level refusal for ungrounded dependent steps, proceeding with independent grounded steps and offering strictly the four legitimate exits.

**Blocked by:** 01: Core User Challenge Contract, Template, and Severity Grading, 02: Clarification Branch Persistence and Insistence Stacking.

Status: resolved

## Acceptance criteria

- [x] Grilling wrapper implements the "fork, never pause" mid-round rule: answer evaluation fires the challenge, held questions leave the frontier via `depends_on` edges, and remaining independent questions are asked in the same round.
- [x] If no independent questions remain in a grilling round, the round closes cleanly with the held set explicitly noted, avoiding artificial pauses.
- [x] In `grill-with-docs`, the decision tree never forks: independent settled decisions write to `CONTEXT.md` and ADRs as usual, while dependent decision nodes stay unfinalized until the clarification branch resolves.
- [x] Grilling resumption is driven by pure frontier mechanics: when a clarification branch resolves, held dependent questions re-enter the frontier automatically, re-grounded against the resolution (reworded on revision/alternative; original wording on supported).
- [x] Implementation wrapper executes readiness checks before dependent coding, checking requirements, invariants, evidence, and critical dependencies.
- [x] Refusal in implementation is strictly step-level, never task-level: the irreversible or ungrounded step is withheld, while all independent grounded tasks proceed.
- [x] Implementation readiness failures present the exact four exits (evidence, bounded risk acceptance, requirement revision, step suspension) without an arbitrary user override.
- [x] Implementation challenge states reuse existing record types (`EVDREQ-*`/`EVD-*`, `waive --by DEC-*`, fragment versioning, clarification branches) without introducing implementation-specific schemas.
