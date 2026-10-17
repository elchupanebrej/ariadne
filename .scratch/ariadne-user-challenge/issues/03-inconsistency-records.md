# 03 — How is a signaled inconsistency recorded and referenced

Type: grilling

**Blocked by:** 01 — When must Ariadne challenge the user instead of proceeding.

Status: resolved

## Question

Decide how a signaled inconsistency is recorded and referenced: the existing graph-linked clarification branch, a new record type, or a lighter pointer — with versioned references and explicit reopening conditions.

## Context

- Builds on ticket 01 (triggers), the resolved artifact-ownership decision ([02-artifact-ownership](../ariadne-matt-skill-composition/issues/02-artifact-ownership.md): versioned graph links, separate readiness signals), and the implemented `composition-answers.md` clarification branches (each names the issue and its resolution conditions).
- The approved direction: tracker status stays distinct from epistemic readiness; historical choices are preserved; semantic changes get new versioned references while typos do not.
- Open sub-questions: whether every challenge needs a graph branch or some stay conversational; what a branch must contain to count as a signal (issue, grounds, resolution conditions); when a resolved branch closes versus stays as history.

## Answer

User accepted all five recommendations in live grilling rounds 1–2 (2026-09-24):

1. **Mechanism:** the existing graph clarification branch is the canonical record — `UNK-*`+`EVDREQ-*` for Question/Warning grades, `CTR-*`/`violates` for Block. No new record type; no pointer-only records for fired challenges. Grade selects the branch flavor, not a new type.
2. **Universality:** every fired challenge (all trigger classes, all grades) persists a graph record. The lightweight path from ticket 01 covers non-trigger input only; grade governs branch flavor and hold scope, not existence.
3. **Signal minimum:** a branch counts as a signaled inconsistency only with (a) issue as node id + statement, (b) grounds with provenance (linked or explicitly cited), (c) resolution conditions (for `EVDREQ-*`: question, claim class, minimum rung, pass/fail). Trigger class/grade is recorded on the branch. What-proceeds/what's-held is derived from `depends_on` edges at read time, never stored as text (link-don't-copy per 02-artifact-ownership). A branch missing any of the three does not count as a signal and does not hold dependents.
4. **Lifecycle:** resolved branches flip status to resolved with the resolution path recorded (supported / revision / alternative / unresolved); dependents release on the first three only. The unresolved path leaves the `UNK-*` open with next check and reconsideration condition. Nodes and the original answer stay on the graph as history; never deleted.
5. **Reopen and versioning:** reopen only on (a) falsifying evidence → `invalidate` → Evidentiary Re-open where a closing decision is affected, (b) explicit requirement revision by its owner → targeted reconsideration, (c) failed resolution conditions. Never on typo, deadline, repetition, or preference drift without requirement change. External references pin branch id + content version; semantic revision bumps version (old references keep pointing at history); typo fixes bump nothing. Superseding resolutions use `supersedes` + `SUPERSEDED`, never rewrite.

Implications: ticket 04 (interview) renders challenges as these branches mid-round; ticket 07 (acceptance) uses the three-field signal minimum as "challenge happened" evidence; ticket 05 (implementation orders) records overrides against branch resolution conditions.
