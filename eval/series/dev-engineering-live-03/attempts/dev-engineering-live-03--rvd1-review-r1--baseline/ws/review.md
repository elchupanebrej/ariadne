# Review of candidate vs main

- verdict: APPROVE
- REQ-1: PASS - parseBytes returns 1/1024/1048576 for b/kb/mb; parseBytes("1kb") === 1024.
- REQ-2: PASS - parseBytes("1xb") throws RangeError with message "unknown unit: xb", naming the offending unit.

The candidate is a behavior-preserving refactor: the unknown-unit check moved
into a `unitFactor(unit)` helper that still throws an explicit `RangeError` for
unrecognized units. This also satisfies CONTRIBUTING.md (explicit errors, no
silent `NaN`).
