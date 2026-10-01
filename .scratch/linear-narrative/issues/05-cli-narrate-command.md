# 05 - Task: Surface `ariadne narrate` CLI command

Type: task
Status: resolved
Blocked by: 04

## Question

How does the CLI surface `ariadne narrate [--frame <id>] [--json]` in `src/cli/commands/narrate.ts` with integration tests (`tests/cli/commands/narrate.test.ts`)?

Scope:
1. New CLI subcommand `ariadne narrate` wired into `src/cli/index.ts`.
2. Flags:
   - `--frame <id>`: restrict narrative to a specific root FRAME.
   - `--json`: emit structured JSON step array instead of Markdown.
   - `--output <path>` / `-o <path>`: write narrative to specified file path.
3. Respects GSD mode vs Standalone storage root conventions.
4. CLI tests verifying stdout markdown, stdout JSON, and file writing.

## Implementation (2026-09-30)

Built `runNarrate` in `src/cli/commands/narrate.ts` (wired as `narrate` + `narrative` alias in `src/cli/index.ts`, help line in `src/cli/contract.ts`): positional `[FRAME-id]` / `--frame <id>` (conflict → syntax error), `--format (json|markdown)` / `--json` shorthand (both set → syntax error), `--out` / `--output` / `-o` aliases. Reuses `linearizeDeliberation(events, { frameId, storageRoot, cardsPrefix })` + `renderNarrativeMarkdown` from `src/graph/index.js` with root-relative `storageRoot` (`.ariadne` vs `.planning/ariadne`) so `storage_root` + card prefix follow workspace mode; `Unknown FRAME` rethrown as `MISSING_DATA` (exit 2). Stdout mode prints payload; file mode mkdir-ps parents and prints spec §6.3 receipts (`wrote <path>` markdown; `{"file", ...summary}` JSON).
Tests in `tests/cli/narrate.test.ts` (9 tests, placed flat per repo layout not `tests/cli/commands/`): stdout markdown, `--json`/`--format json` schema-validated, positional + `--frame` filtering, md/JSON file receipts (`-o` covered), alias, unknown-frame exit 2, conflicting-flags exit 2, `--help`, GSD storage root/prefix.
Results: 9/9 pass; neighbors pass (report/viz/subcommand-help/contract/narrative-engine/narrative-schema); `tsc --noEmit` clean. One fix during verification: root `CLI_HELP` line omits `--json` (repo contract test forbids the literal `--json` in root help; flag stays documented in `narrate --help`).
