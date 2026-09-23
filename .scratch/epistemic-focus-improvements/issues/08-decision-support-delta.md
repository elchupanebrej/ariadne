# Decision/support delta

Type: task
Status: needs-info
Blocked by: none
Rationale: [08](../../../docs/research/epistemic-focus-improvements/08-decision-support-delta.md)

## Outcome

Allow a reviewer to compare two explicit graph history points and see changes
to evidence, support, decision validity, and affected obligations.

## Scope

- Define stable revision/offset/digest inputs rather than an implicit “latest”.
- Project added evidence, invalidated support, lifecycle changes, and affected
  downstream nodes into JSON and a concise readable form.
- Derive all content from canonical records.

## Verification

A controlled falsification fixture identifies exactly the downstream claim and
decision that depend on it; repeated reads are stable.

## Non-goals

No review workflow state, prose parsing, or automatic invalidation without a
dependency path.
