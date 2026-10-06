# CLI Surface and Output Schemas

Type: grilling
Status: resolved
Blocked by: 01, 02
Labels: wayfinder:grilling

## Question

What CLI command name and syntax should be used for this projection, and what are the required output formats and schemas? Specifically:
1. Command naming: `ariadne delta` vs `ariadne diff` (or a subcommand)?
2. Argument structure: positional `ariadne delta <from> [<to>]` or explicit `--from <from> --to <to>`?
3. Output formats: structured JSON (`--format json`) schema layout and human-readable Markdown output layout?
4. What diagnostic codes and exit codes should be returned on errors (e.g. invalid sequence, unknown point, reversed range)?

## Context

`src/multiagent/delta.ts` currently defines an `EpistemicDelta` for merge reconciliation. Naming the CLI verb `ariadne delta` or `ariadne diff` has user-facing conventions in git and Ariadne.
The output must be deterministic across repeated runs on identical history points.

## Answer

1. **Command name & arguments:** `ariadne delta <from> [<to>]`, also allowing explicit flags `--from <from> [--to <to>]`.
2. **Output formats:**
   - Default: Human-readable concise Markdown report organized into summary badges, lifecycle changes table, support diffs, and affected downstream nodes list.
   - Machine format (`--format json`): Emits a deterministic JSON object validated by `DecisionSupportDeltaSchema` containing `from_point`, `to_point`, `evidence`, `support`, `decisions`, `downstream_impact`, and `obligations`.
3. **Exit codes & Diagnostics:**
   - Exit code `0` on successful execution (even when differences exist).
   - Exit code `1` with diagnostic `INVALID_HISTORY_POINT` when `<from>` or `<to>` does not resolve to a valid journal sequence or if `from > to`.
   - Exit code `1` with diagnostic `ROOT_NOT_FOUND` if `--root` does not exist.
