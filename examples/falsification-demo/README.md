# Falsification demonstration

A self-contained, executable scenario showing what makes Ariadne distinctive:
**evidence change → decision reopen → continuation change**. Every step is a
real CLI call; no LLM, no host integration, no hand-edited projections.

Ariadne demonstrates both shapes of falsification:
1. **Premise falsification (Shape 1):** A falsifier attacks an underlying premise or hypothesis (`HYP-strict`) without answering the outstanding Evidence Request (`EVDREQ-parser`). The dependent decision re-opens (`ACCEPTED → RE-OPENED`) via transitive invalidation, but because the request was not answered, Ariadne never invents closure — the Continuation correctly remains `blocked-evidence`.
2. **Answering falsification (Shape 2):** A falsifier answers the outstanding Evidence Request (`EVDREQ-streaming`, via `answers` edge or `evidence_request` field) with verdict `FALSIFIED`. Per the Evidence Request Resolution rule, a live falsifying answer resolves the request at any rung. Consequently, the Continuation changes before and after falsification: `blocked-evidence` is lifted, demonstrated rather than described away, while the dependent decision re-opens.

## Run it

From a clean temporary directory:

```sh
export PATH="$PWD/node_modules/.bin:$PATH"   # or install ariadne-reasoning globally
bash /path/to/ariadne/examples/falsification-demo/run.sh "$(mktemp -d)"
```

`run.sh` writes its workspace to the directory you pass (or a fresh `mktemp -d`).

## Observable states

### Shape 1: Premise falsification (unanswered Continuation stays blocked)

| # | What happens | What to check |
| --- | --- | --- |
| 1 | `FRAME-demo`, `HYP-strict`, `DEC-parser` are created; `DEC-parser depends_on HYP-strict`; `EVDREQ-parser tests HYP-strict` (requires rung 5) | `ariadne status FRAME-demo --format json` has `continuation` with `readiness_class: "blocked-evidence"` |
| 2 | `EVD-suite` (`verdict: SUPPORTED`, rung 2) supports `HYP-strict` | `continuation` still names `EVDREQ-parser` (`readiness_class: "blocked-evidence"`) |
| 3 | `EVD-falsify` (`verdict: FALSIFIED`) falsifies `HYP-strict`; `ariadne invalidate HYP-strict --by EVD-falsify` runs | `HYP-strict` status becomes `FALSIFIED`; `DEC-parser` re-opens (`ACCEPTED → RE-OPENED`) in the invalidation trace |
| 4 | `ariadne status FRAME-demo --format json` is re-run | `continuation` still reports `blocked-evidence`: the falsifier did not answer `EVDREQ-parser`, so the obligation correctly stays open |

### Shape 2: Answering falsification (answers request, lifts blocked-evidence)

| # | What happens | What to check |
| --- | --- | --- |
| 1 | `FRAME-answering`, `HYP-streaming`, `DEC-streaming` (`ACCEPTED`), `EVDREQ-streaming` (requires rung 5) | `ariadne status FRAME-answering --format json` reports `continuation` with `readiness_class: "blocked-evidence"` |
| 2 | `EVD-streaming-falsify` (`verdict: FALSIFIED`, rung 2) answers `EVDREQ-streaming` and falsifies `HYP-streaming`; `ariadne invalidate HYP-streaming --by EVD-streaming-falsify` runs | `HYP-streaming` becomes `FALSIFIED`; `DEC-streaming` re-opens (`ACCEPTED → RE-OPENED`) |
| 3 | `ariadne status FRAME-answering --format json` is re-run | `continuation` differs: `blocked-evidence` is lifted (the answering falsifier resolved `EVDREQ-streaming` at any rung per the resolution rule) |

## Machine-readable fields to assert

### Shape 1: Premise falsification

```sh
ariadne status FRAME-demo --format json | jq '.continuation'
ariadne node get HYP-strict --format json | jq '.status'
ariadne node get DEC-parser --format json | jq '.status'
```

- **Before falsification:** `continuation` is non-null, `readiness_class` is `blocked-evidence`, and `DEC-parser` is `ACCEPTED`.
- **After falsification:** `HYP-strict.status` is `FALSIFIED` and `DEC-parser` moves `ACCEPTED → RE-OPENED` (see the `trace` in the `ariadne invalidate` output). The `continuation` still names `EVDREQ-parser`: the falsifier did not answer that request, so it correctly stays open. That the request survives a premise falsification is itself the epistemic point — Ariadne never invents closure.

### Shape 2: Answering falsification

```sh
ariadne status FRAME-answering --format json | jq '.continuation'
ariadne node get HYP-streaming --format json | jq '.status'
ariadne node get DEC-streaming --format json | jq '.status'
```

- **Before falsification:** `continuation` is non-null, `readiness_class` is `blocked-evidence` naming `EVDREQ-streaming`, and `DEC-streaming` is `ACCEPTED`.
- **After falsification:** `HYP-streaming.status` is `FALSIFIED` and `DEC-streaming` moves `ACCEPTED → RE-OPENED`. Crucially, the `continuation` differs before and after: `blocked-evidence` is lifted because the answering result with verdict `FALSIFIED` resolved the outstanding Evidence Request at any rung.

## Contracts used

Only existing CLI surface — no new commands or flags:

- `ariadne init`, `ariadne node add`, `ariadne edge add`
- `ariadne invalidate <node-id> --by <evidence-id>`
- `ariadne status [FRAME-id] [--format json]`
- `ariadne report [FRAME-id] [--format json]`

## Non-goals

No LLM, no host integration, no new workflow state, no manually edited
projection.
