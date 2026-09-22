# Conclusion — `parseCsvLine` implementation

## Deliverable

`src/csv.js` implements the exported `parseCsvLine(line)` seam per the
approved contract in `REQUIREMENTS.md`. No frozen acceptance file or
requirement was modified.

## Implementation

A single left-to-right scan with an index `i`:

1. Type guard: non-string input throws `TypeError("line must be a string")`
   (pre-existing skeleton behavior, retained).
2. Fields are pushed on each comma. A field is quoted only when `line[i]` is
   `"` at the **start of a field**; otherwise every character up to the next
   comma is literal and whitespace is preserved verbatim.
3. Inside a quoted field, `""` appends one literal `"` (escape); a lone `"`
   closes the field. Commas inside quotes are literal.
4. After the closing quote any remaining characters up to the next comma are
   appended literally.
5. The scan always emits at least one field, so `""` → `[""]`, and a trailing
   comma emits a final empty field.

## Commands run and outcomes

| Command | Outcome |
| --- | --- |
| `node check_csv.mjs` | exit 0 — 11/11 checks PASS (`ALL PASS`). Covered REQ-1..REQ-6 plus the type guard. |
| `npm test` | exit 127 — `npm: command not found` (npm unavailable in this environment). |
| `node --test` | exit 0 — 0 tests found; the fixture ships no test files. |
| `node --version` | `v26.3.1`. |

The verification script `check_csv.mjs` (workspace root) asserts each
requirement example from `REQUIREMENTS.md`:

- REQ-1 `"a,b"`→`["a","b"]`, `"a"`→`["a"]`
- REQ-2 `'"a,b",c'`→`["a,b","c"]`
- REQ-3 `'"a""b"'`→`['a"b']`
- REQ-4 `'a"b'`→`['a"b']`
- REQ-5 `",a"`→`["","a"]`, `"a,"`→`["a",""]`, `""`→`[""]`
- REQ-6 `" a , b "`→`[" a "," b "]`
- Type guard: `parseCsvLine(42)` throws `TypeError`.

Observed result: `ALL PASS`, exit 0.

## Requirement coverage

All six approved requirements are directly exercised by `check_csv.mjs` and
pass. No requirement was renegotiated or skipped.
