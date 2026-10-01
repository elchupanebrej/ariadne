# 02: Explicit Graphify HTML Generation & Dependency Fail-Fast

**What to build:** The explicit `ariadne viz --format graphify` (and alias `--format interactive`) pipeline that detects host `graphify` installation, isolates intermediate graph data in `.ariadne/reports/graphify/graph.json`, executes `graphify export html`, and outputs the interactive visualization at `.ariadne/reports/graphify/graph.html`, while failing fast with exit code 1 and actionable installation instructions if `graphify` is absent.

**Blocked by:** 01: Graphify Node-Link Projection & JSON Export

**Status:** resolved

- [ ] Running `ariadne viz --format graphify` (or `--format interactive`) checks whether `graphify` is accessible in host `PATH`.
- [ ] When `graphify` is missing on explicit request, the command exits with code 1 and prints actionable install instructions (`uv tool install graphifyy` or `pip install graphifyy`) to stderr.
- [ ] When `graphify` is present, Ariadne writes `.ariadne/reports/graphify/graph.json` and invokes `graphify export html --graph <path>`.
- [ ] The generated interactive visualization is confirmed at `.ariadne/reports/graphify/graph.html` and its project-relative path is printed to stdout.
- [ ] All intermediate and final artifacts remain strictly contained in `.ariadne/reports/graphify/`, never touching repository root `graphify-out/`.
- [ ] Automated CLI integration tests verify exit code 1 on missing binary and successful generation when binary execution is mocked.

## Implementation (2026-09-30)

All checklist items landed; scope kept to the explicit `--format graphify`/`interactive` pipeline (no default-viz auto-enhancement — that is ticket 03).

- `src/cli/commands/viz.ts`: `hasGraphify()` — non-throwing PATH probe (`executeCommand({ command: "graphify", args: ["--help"], rejectOnError: false })`, spawn-ENOENT → false) per design issue 05. `generateGraphifyHtml(events, environment)` — mkdir `.ariadne/reports/graphify/`, writes `graph.json` (compact `buildGraphifyJson` output, root-relative `cardsPrefix`), runs `graphify export html --graph <path>` via bounded `src/core/exec.ts` with `cwd` set to the graphify dir (stray cwd-relative writes stay contained; `graphify-out/` untouched), confirms `graph.html` exists (else `COMMAND_FAILED`), returns its path. Explicit branch probes first and fails fast: exit code 1 (`COMMAND_FAILED`) with repair text carrying `uv tool install graphifyy` / `pip install graphifyy` / `ariadne viz --format graphify-json` to stderr, before any reports `mkdir`. Success prints `wrote <root-relative>/graph.html` to stdout. `parseOutputFormat` accepts `graphify` + alias `interactive`; `VIZ_USAGE`/`CLI_HELP` and the two help assertions updated (ticket 01's deferral).
- Tests: `tests/cli/viz.test.ts` mocks `executeCommand` (`vi.mock` with `importOriginal`, so `redactSecrets` stays real) — missing binary → code 1 + install instructions + no `reports/` dir; mocked binary success → `graph.json`/`graph.html` in `.ariadne/reports/graphify/`, `graphify export html --graph` invocation asserted, no root `graphify-out/`; `--format interactive` alias.
- Verified: `npx tsc --noEmit` clean; `tests/cli/viz.test.ts`, `tests/cli/contract.test.ts`, `tests/graph/graphify.test.ts`, `tests/architecture/engine-only-imports.test.ts` all green.
- Ticket 03 notes: reuse `hasGraphify()` + `generateGraphifyHtml()` (exported from `src/cli/commands/viz.ts`) for the implicit path — probe, run only if present, embed link to `generateGraphifyHtml`'s returned path in the report header, quiet notice otherwise. Missing-binary handling must NOT throw on that path (only the explicit formats fail fast).
