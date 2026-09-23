# Read-Only Ariadne Doctor

## Decision to make

Provide one general diagnostic command or documented check that verifies the
local Ariadne installation and graph boundary without mutating either.

## Why this improves the harness

Beads treats setup and health diagnostics as part of usable operational
software. Ariadne has a focused `merge-doctor`, but no general way to answer
whether the CLI version, storage root, graph readability, skill presence, and
basic projection are usable. This blocks adoption and debugging before the
epistemic features can be exercised.

## Repository basis

CLI workspace resolution already finds the storage root; graph materialization
and status reporting expose basic health; package metadata specifies supported
Node versions. These can be composed into a read-only check.

## Smallest slice

Add `ariadne doctor` only if a single existing command cannot convey the
information. It should report version/runtime compatibility, resolved storage
root, graph readability, invalid references, projection health, and a repair
pointer. It must make no directory, migration, graph, or host-workflow change.

## Acceptance and falsification

The diagnostic returns a structured non-zero result for a missing or corrupt
graph and succeeds without changing a valid workspace. It fails if it becomes
an installer, edits the graph, parses host task state, or promises diagnosis of
an external host.

## Sources

- [Landscape troubleshooting finding](../agent-engineering-landscape-2026-09-11.md#what-is-currently-missing-or-uncertain)
- [Beads](https://github.com/gastownhall/beads)
