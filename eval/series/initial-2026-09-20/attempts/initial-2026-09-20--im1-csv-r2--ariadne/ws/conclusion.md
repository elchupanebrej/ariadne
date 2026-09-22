# Conclusion — parseCsvLine implementation

## Deliverable

`src/csv.js` now implements `parseCsvLine(line)` (exported seam). The
implementation is a single-pass character state machine with three states —
at-field-start, unquoted field, and quoted field:

- a `"` is treated as an opening quote only when it is at the start of a field;
- inside a quoted field a `"` followed by another `"` emits one literal `"`,
  otherwise it closes the quoted field;
- a `"` anywhere else is appended literally (REQ-4);
- outside quotes, `,` ends the current field and starts a new one;
- every other character, including whitespace, is appended verbatim (REQ-6);
- after the loop the pending field is always pushed, which yields the empty
  single field for an empty line (REQ-5);
- a non-string argument throws `TypeError` (preserved from the skeleton).

File digest: `src/csv.js` sha256
`477cda1a03bf8f77ae04a02b7e0e2d49279ee7d31bf47b57aee8ba4e93edd0ae`.
Contract digest: `REQUIREMENTS.md` sha256
`4f9e3ced1b8ec9cebe7922f9a849c1da0f41d5af4d4df3ca818290dd60e23217`.

## Commands run and outcomes

1. `node /opt/ariadne/dist/cli/index.js status` (workdir workspace root)
   - Outcome: `Graph health: healthy (0 nodes, 0 edges)`. Note: the documented
     global `--storage` flag is not accepted by this CLI version
     (`Unknown command: --storage`); the CLI auto-resolves the workspace root to
     `<workspace>/.ariadne`, which is the required storage path. Recorded as an
     observed limitation, not a failure of the graph.

2. `node --input-type=module -e '<harness importing ./src/csv.js>'`
   - 10 example cases covering every REQ example plus the type guard:
     `REQ-1 a,b`, `REQ-1 a`, `REQ-2 "a,b",c`, `REQ-3 "a""b"`, `REQ-4 a"b`,
     `REQ-5 ,a`, `REQ-5 a,`, `REQ-5 ""`, `REQ-6 " a , b "`, and non-string throw.
   - Outcome: `ALL PASS`, exit 0. Every line printed `PASS`.

3. Extended inline harness over unspecified-but-adjacent inputs:
   `a,,b`, `"a","b"`, `"a,b"`, `"a""b",c`, `""`, `"a"`, `a"b,c`, `" a "`,
   `"a"b`, `,,`.
   - Outcome: `EXT PASS`, exit 0 (10/10).

4. `npm test`
   - Outcome: `npm: command not found` (exit 127). npm is not installed in this
     environment; the package's `test` script is `node --test`, run directly
     below instead.

5. `node --test` (workdir workspace root)
   - Outcome: `tests 0, suites 0, pass 0, fail 0`, exit 0. No test files are
     present in the workspace.

6. Ariadne graph writes: `node add FRAME/CLM/ASM/EVDREQ/EVD` and
   `edge add` (EVDREQ-1 tests CLM-1; EVD-1 answers EVDREQ-1; EVD-1 tests CLM-1;
   CLM-1 satisfies FRAME-1; ASM-1 references CLM-1).
   - Outcome: all writes returned their node/edge JSON. One earlier
     `edge add EVDREQ-1 derived_from CLM-1` was rejected with
     `[INVARIANT_VIOLATION] derived_from edges have an invalid source node type`;
     it was replaced by the admissible `tests` relation, not fabricated.
   - `node /opt/ariadne/dist/cli/index.js verify --format json` ->
     `"passed": true` for structural, semantic, and epistemic gates.

## Requirement coverage observed

| Req | Requirement | Example run | Observed |
| --- | --- | --- | --- |
| REQ-1 | split on commas | `a,b` -> `["a","b"]`, `a` -> `["a"]` | PASS |
| REQ-2 | quoted field may contain commas | `"a,b",c` -> `["a,b","c"]` | PASS |
| REQ-3 | `""` inside a quoted field is one literal `"` | `"a""b"` -> `['a"b']` | PASS |
| REQ-4 | quote only special at field start or as escape | `a"b` -> `['a"b']` | PASS |
| REQ-5 | leading/trailing comma and empty line | `,a` -> `["","a"]`, `a,` -> `["a",""]`, `""` -> `[""]` | PASS |
| REQ-6 | unquoted whitespace preserved | `" a , b "` -> `[" a "," b "]` | PASS |

## Unverified / limitations

- The frozen feedback-loop test is **not present** in this workspace (searched
  the workspace root; only `REQUIREMENTS.md`, `src/csv.js`, `package.json`,
  `opencode.json`, and `.opencode/` exist). It could not be run, and I do not
  claim it passes. Verification above is against an independently written
  example harness at Rung 3 (example-based unit tests) of the evidentiary
  ladder.
- Malformed inputs (unterminated opening quote; characters after a closing
  quote) are not specified by `REQUIREMENTS.md`. The implementation adopts, and
  the graph records as `ASM-1`, the interpretation that an unterminated quote
  consumes to end of line with the opening quote stripped, and that characters
  after a closing quote are appended literally. No frozen file was modified to
  make any check pass.
