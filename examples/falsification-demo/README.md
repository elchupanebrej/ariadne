# Falsification demonstration

A self-contained, executable scenario showing what makes Ariadne distinctive:
**evidence change → decision reopen → continuation change**. Every step is a
real CLI call; no LLM, no host integration, no hand-edited projections.

## Run it

From a clean temporary directory:

```sh
export PATH="$PWD/node_modules/.bin:$PATH"   # or install ariadne-reasoning globally
bash /path/to/ariadne/examples/falsification-demo/run.sh "$(mktemp -d)"
```

`run.sh` writes its workspace to the directory you pass (or a fresh `mktemp -d`).

## The four observable states

| # | What happens | What to check |
| --- | --- | --- |
| 1 | `FRAME-demo`, `HYP-strict`, `DEC-parser` are created; `DEC-parser depends_on HYP-strict` | `ariadne status FRAME-demo --format json` has a `continuation` object |
| 2 | `EVD-suite` (`verdict: SUPPORTED`) supports `HYP-strict` | the `continuation` names a concrete next action |
| 3 | `EVD-falsify` (`verdict: FALSIFIED`) falsifies `HYP-strict`; `ariadne invalidate HYP-strict --by EVD-falsify` runs | `HYP-strict` status becomes `FALSIFIED` |
| 4 | the same `ariadne status FRAME-demo --format json` is re-run | the decision lifecycle and invalidation trace differ from state 2 |

## Machine-readable fields to assert

```sh
ariadne status FRAME-demo --format json | jq '.continuation'
ariadne node get HYP-strict --format json | jq '.status'
```

- **Before falsification:** `continuation` is non-null, `readiness_class` is
  `blocked-evidence`, and `DEC-parser` is `ACCEPTED`.
- **After falsification:** `HYP-strict.status` is `FALSIFIED` and `DEC-parser`
  moves `ACCEPTED → RE-OPENED` (see the `trace` in the `ariadne invalidate`
  output). The `continuation` still names `EVDREQ-parser`: the falsifier did not
  answer that request, so it correctly stays open. That the request survives a
  falsification is itself the epistemic point — Ariadne never invents closure.

## Contracts used

Only existing CLI surface — no new commands or flags:

- `ariadne init`, `ariadne node add`, `ariadne edge add`
- `ariadne invalidate <node-id> --by <evidence-id>`
- `ariadne status [FRAME-id] [--format json]`

## Non-goals

No LLM, no host integration, no new workflow state, no manually edited
projection.
