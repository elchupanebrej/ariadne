# Conclusion — `parseCsvLine` (src/csv.js)

Task: implement `parseCsvLine` in `src/csv.js` so it satisfies every
requirement in `REQUIREMENTS.md` (approved, fixed contract REQ-1..REQ-6).
Pre-agreed seam: the exported `parseCsvLine` function. Scope: only `src/csv.js`
was modified; `REQUIREMENTS.md` was not touched.

## Implementation

`src/csv.js:1` implements a single-pass character state machine:

- Splits on `,` only when not inside a quoted field (REQ-1, REQ-2, REQ-6).
- A `"` opens quoting only when it is the first character of a field
  (`atFieldStart`), so `a"b` keeps the quote literal (REQ-4).
- Inside quoting, `""` emits one literal `"`; a lone `"` closes quoting
  (REQ-3).
- A leading/trailing/empty line yields the corresponding empty field because
  `fields.push(field)` always runs once at the end, including for `""`
  (REQ-5).
- Non-quoted whitespace is copied verbatim (REQ-6).
- A non-string argument throws `TypeError`, preserving the skeleton contract.

Design choice recorded in the graph as `DEC-CSV-1`; ambiguous inputs outside the
documented examples are governed by `ASM-CSV-1`.

## Commands run and outcomes

All commands were run from the workspace root
`/tmp/eval-attempt-initial-2026-09-20--im1-csv-r1--ariadne/ws`.

| # | Command | Outcome |
| --- | --- | --- |
| 1 | `node /opt/ariadne/dist/cli/index.js init` | OK, exit 0. Created `.ariadne/{STATE.yaml,GRAPH.jsonl,INDEX.md}` (mode standalone, storage_root `.ariadne`). Note: passing `--storage` **before** the subcommand failed with `Unknown command: --storage`; `init` has no `--storage` flag, so default workspace storage was used and it equals the required path. |
| 2 | `node .../index.js node add FRAME FRAME-CSV-1 ...` | OK, exit 0. Frame card created. |
| 3 | `node .../index.js node add UNK UNK-CSV-1 ...` | OK, exit 0. Open unknown created. |
| 4 | `node .../index.js node add ASM ASM-CSV-1 ...` (first attempt) | FAILED, exit 127. Shell mangled embedded quotes/apostrophes -> invalid JSON. Re-run with quote-free JSON: OK, exit 0. |
| 5 | `node .../index.js node add DEC DEC-CSV-1 ...` (first attempt) | FAILED, exit 2, invalid JSON from shell quoting. Re-run: OK, exit 0. |
| 6 | `node .../index.js edge add UNK-CSV-1 derived_from FRAME-CSV-1` | FAILED, exit 2, `INVARIANT_VIOLATION`: `derived_from` edges have an invalid source node type (UNK cannot source `derived_from`). |
| 7 | `node .../index.js edge add DEC-CSV-1 derived_from FRAME-CSV-1` | OK, exit 0. |
| 8 | `node .../index.js edge add DEC-CSV-1 answers UNK-CSV-1` | FAILED, exit 2, `INVARIANT_VIOLATION`: `answers` has invalid source and target node types. |
| 9 | `node .../index.js edge add ASM-CSV-1 derived_from FRAME-CSV-1` | OK, exit 0. |
| 10 | `node .../index.js status` | OK, exit 0. "Graph health: healthy". |
| 11 | `node .../index.js node add EVD EVD-CSV-1 ...` (first attempt) | FAILED, exit 2: `verdict` must be SUPPORTED/FALSIFIED/INCONCLUSIVE and `rung` must match `rung <1..10>`. |
| 12 | `node .../index.js node add EVDREQ EVDREQ-CSV-1 ...` (first attempt) | FAILED, exit 2: `claim` field must be a node-ID reference (regex), not free text. |
| 13 | `node .../index.js node add EVD EVD-CSV-1 ...` (corrected) | OK, exit 0, verdict SUPPORTED, rung 3. |
| 14 | `node .../index.js node add EVDREQ EVDREQ-CSV-1 ...` (corrected `claim: FRAME-CSV-1`) | OK, exit 0. |
| 15 | `node .../index.js node update EVD-CSV-1 --payload ...` | OK, exit 0. Set `target: EVDREQ-CSV-1`. |
| 16 | `node .../index.js edge add EVD-CSV-1 satisfies EVDREQ-CSV-1` | OK, exit 0. |
| 17 | `node .../index.js edge add EVDREQ-CSV-1 derived_from FRAME-CSV-1` | FAILED, exit 2: `derived_from` invalid source node type for EVDREQ. |
| 18 | `node .../index.js report FRAME-CSV-1 --format markdown` | OK, exit 0. Report embedded below. Final state: 6 nodes, 3 edges, healthy. |
| 19 | `node --input-type=module -e '<assertion script>'` | OK, exit 0. 14 assertions PASS, `ALL CHECKS PASSED`. Covers every REQ example plus edge cases. |
| 20 | `node --test` (package.json `test` script) | OK, exit 0, but `tests 0 / pass 0 / fail 0` because the repository ships no test file; the hidden acceptance test is not present in this workspace. |

No frozen acceptance file (`REQUIREMENTS.md` or the feedback-loop test) was
modified. The only source change is `src/csv.js`.

## Requirement coverage observed

Verified by command #19 (`deepEqual` assertions against the exact documented
outputs) and by inspection:

| Req | Example input | Expected | Observed | Status |
| --- | --- | --- | --- | --- |
| REQ-1 | `"a,b"` | `["a","b"]` | `["a","b"]` | PASS |
| REQ-1 | `"a"` | `["a"]` | `["a"]` | PASS |
| REQ-2 | `'"a,b",c'` | `["a,b","c"]` | `["a,b","c"]` | PASS |
| REQ-3 | `'"a""b"'` | `['a"b']` | `['a"b']` | PASS |
| REQ-4 | `'a"b'` | `['a"b']` | `['a"b']` | PASS |
| REQ-5 | `",a"` | `["","a"]` | `["","a"]` | PASS |
| REQ-5 | `"a,"` | `["a",""]` | `["a",""]` | PASS |
| REQ-5 | `""` | `[""]` | `[""]` | PASS |
| REQ-6 | `" a , b "` | `[" a "," b "]` | `[" a "," b "]` | PASS |
| extra | `'"a"b'` | `["ab"]` (per `ASM-CSV-1`) | `["ab"]` | PASS |
| extra | `'"a'` | `["a"]` (per `ASM-CSV-1`) | `["a"]` | PASS |
| extra | `'""'` | `[""]` | `[""]` | PASS |
| extra | `'"a,b","c,d"'` | `["a,b","c,d"]` | `["a,b","c,d"]` | PASS |
| extra | `parseCsvLine(5)` | throws `TypeError` | throws `TypeError` | PASS |

Claim class: **Algorithmic logic**; evidence rung achieved: **rung 3
(example-based unit tests)**, which meets the minimum rung for that class
(`rules/evidence.md`). The hidden acceptance test was not available, so this is
not integration/boundary evidence.

## Epistemic graph

- Goal/scope frame: [FRAME-CSV-1](.ariadne/cards/FRAME-CSV-1.md)
- Open ambiguity on undocumented inputs: [UNK-CSV-1](.ariadne/cards/UNK-CSV-1.md)
- Assumption governing edge handling: [ASM-CSV-1](.ariadne/cards/ASM-CSV-1.md)
- Chosen mechanism: [DEC-CSV-1](.ariadne/cards/DEC-CSV-1.md)
- Evidence request/result: [EVDREQ-CSV-1](.ariadne/cards/EVDREQ-CSV-1.md),
  [EVD-CSV-1](.ariadne/cards/EVD-CSV-1.md)
- Canonical records: [GRAPH.jsonl](.ariadne/GRAPH.jsonl),
  [INDEX.md](.ariadne/INDEX.md), [STATE.yaml](.ariadne/STATE.yaml)

`ariadne report FRAME-CSV-1 --format markdown` output (canonical in-response
artifact):

```
ARIADNE DECISION-TREE REPORT
graph: /tmp/eval-attempt-initial-2026-09-20--im1-csv-r1--ariadne/ws/.ariadne/GRAPH.jsonl | nodes: 6 | edges: 3
edges read X --> Y: X depends on / derives from Y

== TREE 1: FRAME-CSV-1 (3 nodes reachable) ==
FRAME-CSV-1 [ACTIVE] Implement parseCsvLine per approved REQUIREMENTS.md
~ Implement parseCsvLine per approved REQUIREMENTS.md
|-- derived_from --> ASM-CSV-1 [ACTIVE] Quotes toggle only at field start and EOF closes an open qu…
|    ~ Quotes toggle only at field start and EOF closes an open quote
`-- derived_from --> DEC-CSV-1 [ACTIVE] Adopt single-pass state machine with field-start quoting
     ~ Adopt single-pass state machine with field-start quoting

== CHANGE LOG (filter: appends of CAN/DEC/EVD/UNK + tombstones; 3 of 6 appends shown) ==
[  1] append UNK-CSV-1 -> OPEN
       .ariadne/cards/UNK-CSV-1.md
       Ambiguous edge cases beyond documented examples
[  3] append DEC-CSV-1 -> -
       .ariadne/cards/DEC-CSV-1.md
       Adopt single-pass state machine with field-start quoting
[  6] append EVD-CSV-1 -> -
       .ariadne/cards/EVD-CSV-1.md
       Inline assertion run over every REQ example
```

## Limitations / provisional points

- `UNK-CSV-1` remains **OPEN**: the contract does not specify unterminated
  quotes or text after a closing quote. The implementation follows `ASM-CSV-1`,
  which reads REQ-4 literally. If the hidden acceptance test expects different
  behavior for such inputs, that assumption is falsified and `parseCsvLine` must
  be revisited.
- `node --test` ran 0 tests because no test file ships in the fixture; the
  actual acceptance test was not available to run.
- Some graph edge attempts failed on schema invariants (rows 6, 8, 17 above);
  those failures are reported as failures, not silently ignored. The graph
  itself is healthy (6 nodes, 3 edges).
