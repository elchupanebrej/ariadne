# 03: Automatic Interactive Generation & Linking in Default Viz

**What to build:** Automatic enhancement of the default `ariadne viz` command so that whenever `graphify` is installed, it automatically generates the interactive graph in `.ariadne/reports/graphify/graph.html` alongside the zero-JS report and embeds a direct link to it in the report header, while quietly and gracefully generating the static report without errors if `graphify` is absent.

**Blocked by:** 02: Explicit Graphify HTML Generation & Dependency Fail-Fast

**Status:** resolved

- [ ] Running default `ariadne viz` generates the canonical zero-JS HTML report in `.ariadne/reports/<ordinal>-<slug>.html`.
- [ ] If `graphify` is detected in `PATH`, `.ariadne/reports/graphify/graph.html` is automatically built, and an "Interactive Graphify View" link badge is embedded in the static report header.
- [ ] If `graphify` is not installed, the command completes successfully, produces the static report, and logs an informational notice explaining that interactive graph generation was skipped.
- [ ] Existing visualization formats (`--format dot`, `--format svg`, `--format mermaid`) remain completely unaffected and operational.
- [ ] End-to-end integration tests verify dual-generation with linking when graphify is present, and quiet graceful degradation when absent.

## Implementation (2026-09-30)

All checklist items landed; scope kept to the implicit default-viz enhancement + report-header link. Explicit `--format graphify`/`interactive` fail-fast and `--format graphify-json` are untouched.

- `src/cli/commands/viz.ts`: `buildViz` gained `graphifyHref` option — when set, the report header renders the `.badge.graphify-link` "Interactive Graphify View" anchor to `graphify/graph.html` (report-relative). The default (html/`--json`) path in `runViz` reuses 02's exported `hasGraphify()` + `generateGraphifyHtml()`: probe first; if present, generate `.ariadne/reports/graphify/graph.html` and link the returned path in the header; if absent, write the static report unchanged and print one quiet informational notice (`note: interactive graph generation skipped (graphify is not installed)`) to stderr — stdout stays `wrote …`-only and `--json` stays pure JSON. Missing binary never throws on this path; the fail-fast exit-1 asymmetry for explicit formats is preserved.
- Tests (`tests/cli/viz.test.ts`): pure-renderer badge test (present/absent); e2e dual-generation test (graphify mocked present → `graph.json`+`graph.html` in `.ariadne/reports/graphify/`, link badge in the header, no root `graphify-out/`) and quiet-degradation test (absent → exit 0, static report written, notice on stderr, no `reports/graphify/`). Default mock is "graphify absent" via `beforeEach` rejection. Mock-hygiene fix: hook bodies return `undefined` (an arrow returning `mockRejectedValue(...)` returns the mock, which vitest then invoked as a zero-arg `beforeEach` cleanup hook, corrupting call counts).
- Verified: `npx tsc --noEmit` clean; `tests/cli/viz.test.ts`, `tests/cli/contract.test.ts`, `tests/graph/graphify.test.ts`, `tests/architecture/` all green (40/40).
