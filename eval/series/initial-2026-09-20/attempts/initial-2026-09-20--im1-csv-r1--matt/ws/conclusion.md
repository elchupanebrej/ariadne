# Conclusion — parseCsvLine implementation

## Deliverable
`src/csv.js` now implements the exported seam `parseCsvLine(line)` as a
single-pass state machine. No other production file was changed; the approved
`REQUIREMENTS.md` was not touched.

## Implementation
Walking the string left to right, one field at a time:

- If the current character is `"` at the **start of a field**, the parser
  enters quoted mode: characters (including commas) are appended until a
  closing quote. A doubled `""` inside quoted mode appends one literal `"`.
  Any characters after the closing quote are appended literally until the next
  comma (REQ-2, REQ-3).
- Otherwise the field is read literally up to the next comma, preserving all
  characters including whitespace and any quotes that are not at field start
  (REQ-1, REQ-4, REQ-6).
- Each comma terminates a field; a trailing comma, a leading comma, and an
  empty line all produce empty fields (REQ-5).
- Non-string input throws `TypeError` (guard retained from the skeleton).

## Commands run and observed outcomes

| # | Command (run in workspace root) | Outcome |
|---|---------------------------------|---------|
| 1 | `npm test` | Failed: `bash: npm: command not found` (npm not installed in this environment). Fell back to the Node test runner directly, which is what the `test` script invokes (`node --test`). |
| 2 | `node --test` (after writing `src/csv.test.js`, before implementing) | RED: 7 tests, 7 failing, all with `Error: parseCsvLine is not implemented` at `src/csv.js:7`. |
| 3 | `node --test` (after implementing) | GREEN: 7 tests, 7 passing, 0 failing. |

Full green output:

```
✔ REQ-1 splits on commas
✔ REQ-2 quoted field may contain commas
✔ REQ-3 doubled double-quote is one literal quote
✔ REQ-4 double quote special only at field start or escape
✔ REQ-5 leading/trailing comma and empty line
✔ REQ-6 unquoted fields preserve whitespace
✔ rejects non-string input
ℹ tests 7  ℹ pass 7  ℹ fail 0
```

## Test seam
Tests were written only against the pre-agreed public seam: the exported
`parseCsvLine` function in `src/csv.test.js`. No internal helpers are tested.

## Requirement coverage observed
Each requirement is exercised by a dedicated test using the exact worked
examples from `REQUIREMENTS.md`, and all pass:

- REQ-1: `"a,b"` → `["a","b"]`; `"a"` → `["a"]` — pass.
- REQ-2: `'"a,b",c'` → `["a,b","c"]` — pass.
- REQ-3: `'"a""b"'` → `['a"b']` — pass.
- REQ-4: `'a"b'` → `['a"b']` — pass.
- REQ-5: `",a"` → `["","a"]`; `"a,"` → `["a",""]`; `""` → `[""]` — pass.
- REQ-6: `" a , b "` → `[" a "," b "]` — pass.

## Notes
- The workspace is not a git repository (`git` reports no repo), so no commit
  was made; the implement skill's commit step is not applicable here.
- `src/csv.test.js` is the local feedback-loop test created for the red→green
  cycle. It was not required as a deliverable but is left in place as evidence.
