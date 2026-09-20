# Evaluation findings ledger

The comparative suite is advisory, not an automatic release gate. Record
confirmed critical failures, judge disagreements, and inconclusive
experiments here and resolve them before claiming that the affected behavior
is supported. Keep null and negative results visible; do not tune scenarios
to improve scores.

## Rules

- **Confirmed critical failure** — an outcome that shows the affected
  behavior is unsafe or wrong under a condition the scenario intended to
  exercise (for example a missed mandatory reconsideration or a fabricated
  evidence claim). Before any "supported" claim for that behavior, the row
  must have a `resolved` resolution that names the fix or the explicit
  accepted limitation, plus the series/eval version where it was re-checked.
- **Judge disagreement** — a disputed or malformed judgment. It is not a
  pass. Record the packet id and adjudicate it (`eval/run.sh adjudicate`)
  or mark it `inconclusive`; a resolution must cite the retained evidence,
  not the judge's prose alone.
- **Inconclusive experiment** — missing attempts, budget exhaustion,
  technical failures, uncovered dialogue questions, or a corpus/environment
  mismatch that prevented a usable comparison. It stays visible and may not
  be silently dropped or re-run selectively.
- **Regression example** — a case reclassified after it informed tuning
  (`eval/run.sh corpus reclassify`). Its later results are regression
  checks, never independent held-out evidence. Register a replacement
  frozen case before making a new held-out claim.
- Every row links the retained trace and the report that showed it. Paid
  follow-up work is a separate task with its own explicit budget.

## Ledger

| id | recorded | type | case / series | evidence link | status | resolution |
| --- | --- | --- | --- | --- | --- | --- |
