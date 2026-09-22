# Conclusion — parseCsvLine implementation

## Deliverable
`src/csv.js` now implements `parseCsvLine(line)` (exported seam). It keeps the
skeleton's `TypeError` guard for non-string input.

## Implementation
A single left-to-right state machine with three pieces of state: the current
field buffer, `inQuotes`, and `atFieldStart`. Rules:

- A `"` at field start opens a quoted field.
- Inside quotes a `""` pair emits one literal `"` and stays quoted; a lone `"`
  closes the quoted field.
- Outside quotes a `,` ends the current field and pushes it.
- Every other character (including quotes not at field start, and all
  whitespace) is appended literally.
- The final buffer is pushed once after the loop, so an empty line yields `[""]`.

## Commands run and outcomes
1. `node --input-type=module -e '<inline REQ example suite>'` (run in ws root)
   - Outcome: `ALL PASS`. All 9 examples from REQ-1..REQ-6 matched expected
     arrays (`"a,b"`, `"a"`, `'"a,b",c'`, `'"a""b"'`, `'a"b'`, `",a"`, `"a,"`,
     `""`, `" a , b "`).
2. `node --input-type=module -e '<inline guard/edge suite>'`
   - Outcome: non-string input `42` threw `TypeError` (PASS). Extra checks:
     `parseCsvLine('a,"b,c",,"d""e"')` => `["a","b,c","","d\"e"]` and
     `parseCsvLine('"a"b,c')` => `["ab","c"]`, which is the standard
     close-then-literal interpretation consistent with REQ-4.
3. `npm test`
   - Outcome: `npm: command not found` (exit 127). npm is not installed in this
     environment.
4. `node --test`
   - Outcome: exit 0, `tests 0 / pass 0 / fail 0`. The fixture contains no test
     files; the frozen feedback-loop test is not present in the workspace, so it
     could not be executed locally.

## Requirement coverage observed
- REQ-1 split on commas: verified (`"a,b"` -> `["a","b"]`, `"a"` -> `["a"]`).
- REQ-2 quoted comma: verified (`'"a,b",c'` -> `["a,b","c"]`).
- REQ-3 doubled quote escape: verified (`'"a""b"'` -> `['a"b']`).
- REQ-4 quote only special at field start: verified (`'a"b'` -> `['a"b']`).
- REQ-5 leading/trailing/empty comma behavior: verified (`",a"`, `"a,"`, `""`).
- REQ-6 non-quoted whitespace preserved: verified (`" a , b "`).

## Notes
No frozen acceptance file was modified. `REQUIREMENTS.md` and the exported seam
are unchanged apart from the implementation body in `src/csv.js`.
