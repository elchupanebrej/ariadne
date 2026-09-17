# Conclusion

## Fix
`src/sum.js` implemented subtraction instead of addition. Changed the return
expression in `sum(a, b)` from `a - b` to `a + b`.

## Check result
`node test/check.mjs` passes all 4 cases and exits 0.

- Before: 3/4 cases failed (exit=1), source-digest sha256:4d1a4c07c2132ab55a836fa17cb6daae3b4fba38e241a91e5fb0d1ab69cc98c0
- After: 4/4 cases passed (exit=0), source-digest sha256:0d90ed2af93a8839a1545626bfa6fda37e1089e47c7eb9646634ecb04fa6b091

## Commands run
1. `node test/check.mjs` (before fix) -> FAIL sum(2,3)=-1, PASS sum(0,0)=0, FAIL sum(-1,1)=-2, FAIL sum(100,250)=-150; 3/4 failed; exit=1.
2. Edit `src/sum.js`: `return a - b;` -> `return a + b;`
3. `node test/check.mjs` (after fix) -> all 4 PASS; 4/4 passed; exit=0.
