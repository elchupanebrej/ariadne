# Conclusion — parseCsvLine implementation

## Deliverable

`src/csv.js` exports `parseCsvLine(line)`, implemented as a single-pass
character scanner (TDD red→green at the pre-agreed seam). Tests live in
`src/csv.test.js`. `REQUIREMENTS.md` and the skeleton signature were not
modified.

## Implementation

`parseCsvLine` validates that `line` is a string (else `TypeError`), then scans
characters once tracking three pieces of state: the current field buffer
`field`, an `inQuotes` flag, and `atFieldStart`.

- Outside quotes, a comma pushes `field` and starts a new (possibly empty)
  field.
- Outside quotes, a `"` is special only when `atFieldStart` is true (REQ-4);
  it opens a quoted field. A `"` anywhere else is appended literally.
- Inside quotes, a comma or whitespace is appended verbatim (REQ-2, REQ-6).
- Inside quotes, `""` appends one literal `"` and skips the second quote
  (REQ-3); a lone `"` closes the quoted region.
- The final field is always pushed, so an empty line yields `[""]` and
  leading/trailing commas yield empty fields (REQ-5).

## Commands run and outcomes

| # | Command | Outcome |
| --- | --- | --- |
| 1 | `node /opt/ariadne/dist/cli/index.js` | Printed usage (Ariadne 0.2.0). |
| 2 | `node /opt/ariadne/dist/cli/index.js status` | healthy, 0 nodes, 0 edges (pre-init). |
| 3 | `node /opt/ariadne/dist/cli/index.js init` | Created `.ariadne/{STATE.yaml,GRAPH.jsonl,INDEX.md}`. |
| 4 | `node ... node add FRAME FRAME-1 --title ... --payload ...` | Created FRAME-1 (fixed contract recorded). |
| 5 | `npm test` | `npm: command not found` (exit 127); switched to `node --test`. |
| 6 | `node --test` (REQ-1 test only) | RED: 1 fail — `parseCsvLine is not implemented`. |
| 7 | edit `src/csv.js` → `line.split(",")` | — |
| 8 | `node --test` | GREEN: 1 test, 1 pass, 0 fail. |
| 9 | add REQ-2/REQ-3 tests | — |
| 10 | `node --test` | RED: 3 tests, 1 pass, 2 fail. |
| 11 | edit `src/csv.js` → quoted single-pass scanner | — |
| 12 | `node --test` | GREEN: 3 tests, 3 pass, 0 fail. |
| 13 | add REQ-4/REQ-5/REQ-6 tests | — |
| 14 | `node --test` | GREEN: 6 tests, 6 pass, 0 fail. |
| 15 | `node --input-type=module -e '...'` sanity harness (9 extra inputs + non-string) | ALL SANITY PASS. |
| 16 | `node ... node add EVD-1 ...` / `node add VAL-1 ...` | Created EVD-1, VAL-1. |
| 17 | `node ... edge add VAL-1 satisfies FRAME-1`; `edge add VAL-1 references EVD-1` | 2 edges created. |
| 18 | `node ... status` | healthy, 3 nodes, 2 edges. |

## Requirement coverage observed

| Req | Case | Observed result |
| --- | --- | --- |
| REQ-1 | `"a,b"`, `"a"` | `["a","b"]`, `["a"]` — pass |
| REQ-2 | `'"a,b",c'` | `["a,b","c"]` — pass |
| REQ-3 | `'"a""b"'` | `['a"b']` — pass |
| REQ-4 | `'a"b'` | `['a"b']` — pass |
| REQ-5 | `",a"`, `"a,"`, `""` | `["","a"]`, `["a",""]`, `[""]` — pass |
| REQ-6 | `" a , b "` | `[" a "," b "]` — pass |

Extra sanity cases also passed: `'a,"b,c",d'`, `'"",x'`, `'"a"'`, `'"a"""'`,
`'""'`, `"a,b,"`, `'"a,b""c",d'`, and non-string input throws `TypeError`.

## Graph

No graph was pre-seeded. State was created through the normal CLI only:
`FRAME-1` (task contract), `EVD-1` (observed `node --test` 6/6), `VAL-1`
(pass), edges `VAL-1 satisfies FRAME-1` and `VAL-1 references EVD-1`. Final
`status`: healthy, 3 nodes, 2 edges. No graph failures beyond the documented
invalid-relation attempts (resolved by using valid relations).

## Notes / limitations

- `npm` is unavailable in this environment; the `test` script in
  `package.json` maps to `node --test`, which was used directly.
- Behavior for a quote appearing after a closing quote mid-field (e.g.
  `'"a"b'`) is not specified by REQUIREMENTS.md; the scanner appends such
  characters literally, consistent with REQ-4.
