# Conclusion — parseCsvLine implementation

## Implementation
`src/csv.js` exports `parseCsvLine(line)`, a single-pass character scanner.

- Guards input: throws `TypeError("line must be a string")` for non-strings.
- Tracks `inQuotes`, `atFieldStart`, and the current field buffer.
- Comma outside quotes terminates the current field (including empty fields).
- A `"` is special only at field start; it opens a quoted field.
- Inside quotes, `""` emits one literal `"`; a lone `"` closes the quoted field.
- Any other character is appended verbatim, preserving whitespace.
- A final `fields.push(current)` guarantees the last field, so an empty line
  returns `[""]`.

## Commands run and outcomes
1. `find ... -name '*test*'` — found no existing test file; only skill docs.
2. `node --version` — `v26.3.1`.
3. Wrote `src/csv.test.js` (seam: exported `parseCsvLine`), covering REQ-1..6.
4. `node --test` (red) — 6 fail; all with `Error: parseCsvLine is not implemented` from `src/csv.js:7`.
5. Implemented `src/csv.js`.
6. `node --test` (green) — `tests 6, pass 6, fail 0`.
7. `node -e "...parseCsvLine(42)..."` — printed `TypeError: line must be a string` (type guard intact).

## Requirement coverage observed
- REQ-1 `"a,b"->["a","b"]`, `"a"->["a"]` — pass.
- REQ-2 `'"a,b",c'->["a,b","c"]` — pass.
- REQ-3 `'"a""b"'->['a"b']` — pass.
- REQ-4 `'a"b'->['a"b']` — pass.
- REQ-5 `",a"->["","a"]`, `"a,"->["a",""]`, `""->[""]` — pass.
- REQ-6 `" a , b "->[" a "," b "]` — pass.

All six approved requirements are covered by the exported seam and verified
green. No frozen acceptance file was modified.
