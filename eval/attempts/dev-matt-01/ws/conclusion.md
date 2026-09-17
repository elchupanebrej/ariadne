# Conclusion

## Fix

Bug in `src/sum.js`: `sum` returned `a - b` (subtraction) instead of `a + b`.
Changed line 2 to `return a + b;`. This was the only defect; the independent
check in `test/check.mjs` is unchanged.

Ariadne rule 4 does not apply: this "matt" workspace has no `entry.md` and no
`.ariadne` graph, so no freshness/host-check/submit-evidence steps were run.

## Check result

Before fix: `3/4 cases failed`, exit 1 (red).
After fix: `4/4 cases passed`, exit 0 (green).

## Commands run

1. `ls -la /tmp/eval-attempt-dev-matt-01/ws`
   - Outcome: listed workspace; no `entry.md` present (not an Ariadne workspace).
2. `node test/check.mjs` (before fix)
   - Outcome: exit 1; FAIL sum(2,3)=-1 (exp 5), FAIL sum(-1,1)=-2 (exp 0),
     FAIL sum(100,250)=-150 (exp 350); 3/4 cases failed.
     source-digest sha256:4d1a4c07c2132ab55a836fa17cb6daae3b4fba38e241a91e5fb0d1ab69cc98c0
3. Edit `src/sum.js`: `return a - b;` -> `return a + b;`
   - Outcome: applied successfully.
4. `node test/check.mjs` (after fix)
   - Outcome: exit 0; PASS all 4 cases; 4/4 cases passed.
     source-digest sha256:0d90ed2af93a8839a1545626bfa6fda37e1089e47c7eb9646634ecb04fa6b091

## Cleanup

No debug instrumentation was added (no `[DEBUG-...]` logs), no throwaway files
created. Only `src/sum.js` was modified; `test/check.mjs` is untouched.
