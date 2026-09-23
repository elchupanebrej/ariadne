# 05 - Task: Surface `ariadne narrate` CLI command

Type: task
Status: open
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
