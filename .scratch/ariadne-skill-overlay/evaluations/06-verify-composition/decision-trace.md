# Decision trace: seven resolved composition decisions to evaluations

Ticket 06 requires every resolved composition decision from
`.scratch/ariadne-matt-skill-composition/` to be traced to an evaluation. This
is an audit-artifact trace, not new behavioral evidence: each row names the
normative rule text, the predecessor evaluation that exercised it, and the
ticket-06 integration re-verification (or the reason none was required).
Predecessor evaluations are reused by reference where the exercised text is
unchanged; the ticket-06 runner covers the new integration surface (the nested
and synthesis obligations added by this ticket and the end-to-end chain).

| # | Resolved decision | Normative location | Predecessor evidence | Ticket-06 re-verification |
| --- | --- | --- | --- | --- |
| 01 | Applicability by decision significance; task scope; no activation by mention | `ariadne-prime/SKILL.md` § Activate step 2; `rules/composition.md` § Trigger and scope | 01 E1a/E1b/E2/E3; 02 E7 | IV1 (grilling obligations under the same task), IV2 (mention/synthesis does not start a workflow), IV5 (label is not evidence) |
| 02 | Artifact authority, versioned fragment links, separate readiness signals, semantic freshness, historical ownership | `rules/composition.md` § Artifact links and freshness | 01 E5 (ready-for-agent + falsified premise), 01 E6 (semantic vs typo, invalidation without replacement) | IV2 (downstream `ready-for-agent` label with open choice), IV5 (falsified grounds, tracker file unchanged), IV1 (fragment v1 link) |
| 03 | Method- and claim-matched evidence; scoped documentary support; bounded prototype meaning; independent test expectations; distinct review/merge findings; visible contradictions | `rules/composition.md` § Grounds before action; `rules/composition-grilling.md` § Claim-matched evidence; `rules/composition-implementation.md` § Expected outcomes, § Completion claims | 02 E4/E5/E7; 03 E4; 04 E2/E6 | IV1 (probe receipts, unit claim scope), IV4a–d (authoring/teaching/setup/migration narrow scopes), IV2 (open measurement) |
| 04 | Route uncertainty by effect; synthesis without interviewing; nested authority; actual-change review; merge choices; resume after invalidation | `rules/composition-answers.md` (clarification, resolution, risk, hard constraints, resume); `rules/composition-implementation.md` (readiness, experiments, review, merge, discoveries); `rules/composition-grilling.md` § Available frontier; `rules/composition-continuation.md` § Resumption, § Task scope | 03 E1/E3/E5/E6/E7/E8; 04 E1/E3/E4/E5 | IV1 (interview → unsupported answer → resolution → implementation → falsification), IV2 (synthesis-only/no interview), IV3 (nested prototype inside planning), IV5 (dependent work pauses despite a tracker label) |
| 05 | Continuation payload, freshness before dependent use, proportionate transfer, parent reconciliation, missing-context recovery | `rules/composition-continuation.md` | 05 E1–E5 | Reused by reference: the ticket-06 rule edits do not touch continuation text; the 05 rerun reproduced 110 PASS / 0 FAIL. IV1 exercises the same-session transfer discipline (rules reloaded, grounds re-read). |
| 06 | Observable sequences, per-skill coverage, repeated critical runs, configuration-scoped acceptance | This evaluation directory: `run.sh`, `README.md`, `coverage-matrix.md` | 01–05 runner summaries (`evidence/rerun-summary.log` in each) | IV1–IV6, variant-a and variant-b runs, consolidated matrix in `coverage-matrix.md` |
| 07 | Transport-neutral continuation: document, startup prompt, supported compaction summary | `rules/composition-continuation.md` § Continuation payload; `ariadne-prime/SKILL.md` § Continue | 05 E1/E3 | Reused by reference; compaction itself remains unverified (host compaction not invoked) and is reported as such in the matrix and README. |

## Decision-to-rule edits in this ticket

The 06 inspection found that three resolved decisions (04 items 2 and 3, and 03
item 1's action-scoped application to teaching/authoring/setup/migration) had
no normative text in the installed rules. Ticket 06 fixes them additively:

- `rules/composition.md` § Nested and non-code workflows (new): nested skill
  scope, prototype end-state, non-code evidentiary scopes.
- `rules/composition-answers.md` § Workflow preservation (extended): a
  synthesis-only request records open choices without starting an interview and
  keeps the readiness limitation visible under a downstream `ready-for-agent`
  label.

Both edits are additive and do not change the text exercised by the
predecessor runners. The predecessor rule digests are recorded in their
READMEs; the ticket-06 configuration header records the new digests, and the
`composition.md`/`composition-answers.md` digest change from the 04/05 values is
the disclosed integration change. No new architectural decision was exposed by
the inspection, so no new decision ticket was created (see README § New
decisions).
