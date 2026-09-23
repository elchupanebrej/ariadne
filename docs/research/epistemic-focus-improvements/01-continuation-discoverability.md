# Continuation Discoverability

## Decision to make

Make the existing continuation projection discoverable without widening the
runtime. The public grammar must show that `ariadne status FRAME-id` and
`ariadne report FRAME-id --format json` return a continuation only when a root
node is supplied.

## Why this is a priority

The comparison found a concrete mismatch: README and CLI help said bare
`status` chose the next operation, while the implementation only calls
`buildContinuation` when it receives a positional node ID. The existing
implementation is already deterministic and fail-closed; the defect was that a
new user could not discover it. Beads and PWF demonstrate the product value of
a compact, restartable orientation surface, but Ariadne's output must remain an
epistemic continuation rather than a task claim or scheduler command.

## Repository basis

- `src/cli/commands/status.ts` computes a continuation for a supplied root and
  otherwise reports graph health and frontier.
- `src/cli/commands/report.ts` attaches the same continuation to JSON reports
  for a supplied root.
- `tests/cli/continuation.test.ts` already specifies ready, blocked, evidence,
  dependency, and contradiction outcomes.

## Smallest slice

Correct README, root help, command help, and the CLI contract test. State that
the positional value is a graph node ID, normally a `FRAME-*` root. Do not add
a new command, state file, or selection heuristic.

## Acceptance and falsification

`ariadne --help`, `ariadne status --help`, and `ariadne report --help` must all
publish the optional positional ID. A copied README invocation must produce a
continuation for a seeded root. The work fails if bare `status` is still claimed
to pick an action, or if the fix starts persisting workflow state.

## Sources

- [Landscape finding](../agent-engineering-landscape-2026-09-11.md#what-is-currently-missing-or-uncertain)
- [Beads](https://github.com/gastownhall/beads)
- [PWF](https://github.com/paul-gauthier/parallel-workflow-framework)
