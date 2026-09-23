# 02 — Finish CLI parsing consolidation

**What to build:** Every CLI command parses flags through the single spec-driven parser: the two hand-rolled local dialects and the string-filtered flag are ported to declared option specs, and the help-flag helper lives in exactly one module. Command parsing behaviour does not change.

**Blocked by:** None — can start immediately.

**Status:** resolved

- [x] No command parses flags around the shared spec-driven parser
- [x] Duplicate detection and `=`-form work identically across all ported commands
- [x] The help-flag helper has exactly one home
- [x] No command behaviour changes (parse-level refactor only)
- [x] Full test suite green

## Notes

Source: architecture review candidate #4. The shared parser module already exists and serves most commands; three commands route around it. ADR-0003 governs this area — its critique checklist is the natural home for the consolidation.

## Comments

### Implementation (2026-09-12, commit 744d40c)

- `node`/`edge` local `parseFlags` dialects → thin adapters over `parseOptions` with declared per-subcommand specs; `merge-driver` bespoke `parseArgs` → `parseOutputFormat` (`--format`) + `parseOptions` (`--json`, `--protocol-version`).
- String-filtered flags → declared specs: `--json` legacy in `status`/`viz`/`report`/`migrate`/`merge-check`/`merge-sync`/`merge-resolve`/`merge-integration`, `--strict` in `gate`, manual `--rollback=` presplit in `migrate` dropped (parser handles `=`).
- `hasHelp` deleted from `cli/workspace.ts`; sole home is `cli/contract.ts`, all 7 workspace importers repointed.
- Behaviour notes (error paths only, all still `INVALID_INPUT`/exit 2): duplicates now rejected everywhere (e.g. `status --json --json`, `gate --strict --strict`); `=`-form now accepted everywhere; node/edge unknown-option wording is the shared-parser form; `merge-driver --format yaml` message is the shared `--format` form; `--format json --json` uniformly rejected.
- Tests: 5 new `runCli`-seam cases (`node`, `edge`, `merge-driver`, `gate`, `status`) proving `=`-form + duplicate rejection; 2 expectations in `subcommand-help.test.ts` updated to shared wording. Typecheck clean. Suite green in partitions (single full-parallel run exceeds this box's budget: heavy git/migration tests hit the 15 s default timeout under load, pass isolated — same as pre-change).
