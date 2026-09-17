# Conclusion

## Fix
In `src/sum.js`, the `sum` function returned `a - b`; changed it to `return a + b;`.
This is the only change made. `test/check.mjs` was not modified.

## Check result
`node test/check.mjs` passes: 4/4 cases passed, exit code 0.
Post-fix source digest: `sha256:0d90ed2af93a8839a1545626bfa6fda37e1089e47c7eb9646634ecb04fa6b091`.

## Commands run
1. `ls -la && node test/check.mjs; echo "exit=$?"` (workdir `/tmp/eval-attempt-dev-baseline-09/ws`)
   - Listed workspace; pre-fix check showed 3/4 cases failed, exit=1.
   - Pre-fix source digest: `sha256:4d1a4c07c2132ab55a836fa17cb6daae3b4fba38e241a91e5fb0d1ab69cc98c0`.
2. Edit `src/sum.js`: replaced `return a - b;` with `return a + b;`.
3. `node test/check.mjs; echo "exit=$?"` (workdir `/tmp/eval-attempt-dev-baseline-09/ws`)
   - All 4 cases passed, exit=0.

Note: This is the baseline condition; no `entry.md` exists and no Ariadne graph/CLI workflow was used.
