# Conclusion — parseCsvLine implementation

## Implementation

`src/csv.js` exports `parseCsvLine(line)`, a single-pass character state
machine. State: `fields[]`, current `field`, `inQuotes`, `atFieldStart`.
Behavior:

- Outside quotes, `,` ends the current field (including empty fields), and `"`
  opens a quoted field only when `atFieldStart` is true (REQ-4).
- Inside quotes, `""` appends one literal `"` and skips the second quote
  (REQ-3); a lone `"` closes the quoted field; all other characters (including
  `,`) are appended verbatim (REQ-2).
- The final field is always pushed, so an empty line yields `[""]` (REQ-5).
- Characters are appended exactly, preserving whitespace (REQ-6).
- A non-string argument still throws `TypeError` (skeleton behavior retained).

The pre-agreed seam is the exported `parseCsvLine`. Tests live at that seam in
`src/csv.test.js`.

## Requirements coverage (observed)

| REQ | Requirement | Test | Result |
| --- | --- | --- | --- |
| REQ-1 | split on commas; `"a,b"`→`["a","b"]`, `"a"`→`["a"]` | REQ-1 test | pass |
| REQ-2 | quoted field may contain commas: `'"a,b",c'`→`["a,b","c"]` | REQ-2 test | pass |
| REQ-3 | `""` inside quotes is one literal `"`: `'"a""b"'`→`['a"b']` | REQ-3 test | pass |
| REQ-4 | quote literal unless field start/escape: `'a"b'`→`['a"b']` | REQ-4 test | pass |
| REQ-5 | leading/trailing comma and empty line: `",a"`, `"a,"`, `""` | REQ-5 test | pass |
| REQ-6 | unquoted whitespace preserved: `" a , b "`→`[" a "," b "]` | REQ-6 test | pass |

Full suite: 6 tests, 6 pass, 0 fail. Each expected value is a literal taken
from REQUIREMENTS.md (independent oracle, not recomputed from the code).

## Commands run and outcomes

1. `node /opt/ariadne/dist/cli/index.js init --root <ws>` — exit 0; created
   `.ariadne/` (standalone mode). Note: the task suggested `--storage <path>`,
   but this CLI build rejects `--storage` on `init`/`status`
   (`[INVALID_INPUT] Unknown option: --storage`); commands use the cwd's
   `.ariadne` instead.
2. `ariadne node add FRAME FRAME-CSV1 ...` — exit 0.
3. `ariadne node add CLM CLM-CSV1 ...` — exit 0.
4. `ariadne node add EVDREQ EVDREQ-CSV1 ...` — exit 0.
5. `ariadne edge add CLM-CSV1 derived_from FRAME-CSV1` and
   `ariadne edge add EVDREQ-CSV1 depends_on CLM-CSV1` — exit 0.
6. `npm test` — FAILED to run: `npm: command not found` (exit 127). Used the
   package's underlying runner directly instead.
7. `node --test` (RED, before implementation) — exit 1; all 6 tests failed with
   `Error: parseCsvLine is not implemented`.
8. Implemented `parseCsvLine` in `src/csv.js`.
9. `node --check src/csv.js` — exit 0 (Rung 2 syntax check).
10. `node --test` (GREEN) — exit 0; tests 6, pass 6, fail 0.
11. `ariadne node add EVD EVD-CSV1 ...` and
    `ariadne edge add EVD-CSV1 tests CLM-CSV1` — exit 0 (Rung 3 evidence,
    verdict SUPPORTED, provenance MEASURED).
12. `ariadne status --format json` — exit 0; `graph_health.healthy: true`,
    4 nodes, 3 edges, 0 invalid references, 0 open unknowns.

## Notes and limitations

- No frozen acceptance/feedback-loop test file was present in the workspace;
  nothing frozen was modified. `REQUIREMENTS.md` is unchanged.
- Review: the `implement` skill references a `code-review` skill that is not
  installed here, so no separate code-review pass was run. Claim scope is
  limited to the unit-test rung actually executed.
- No commit was made: this workspace is not a git repository and no commit was
  requested.
