# Falsification Demonstration

## Decision to make

Publish one end-to-end, reproducible example in which new evidence falsifies a
previously supported path, reopens its dependent decision, and changes the
reported continuation.

## Why this improves the product

The graph's distinctive promise is not a list of operations. It is that the
validity of a conclusion changes when its evidence changes. The comparison
found that the public introduction names commands but does not show this result.
Superpowers and GSD make their operational workflows concrete through examples
and verification artifacts. Ariadne needs the analogous demonstration of an
epistemic transition, without adopting either project's workflow ownership.

## Repository basis

The repository already has executable fixtures for invalidation, reopening, and
continuation in `tests/cli/evidentiary-reopen.test.ts` and
`tests/cli/continuation.test.ts`. The example can use those facts but should be
a user-facing, standalone fixture rather than a prose transcription of a test.

## Smallest slice

Create a small example workspace and a short README section with four visible
states: initial claim, supporting evidence and decision, falsifying evidence,
then changed report/continuation. Include exact commands and expected
machine-readable fields. Keep it file-based and deterministic.

## Acceptance and falsification

A clean checkout can run the documented commands and observe a changed
decision status plus a changed continuation. The work fails if it needs an LLM,
a particular host, hidden setup, or manual editing of a generated projection.

## Sources

- [Landscape finding](../agent-engineering-landscape-2026-09-11.md#what-is-currently-missing-or-uncertain)
- [Superpowers execution guidance](https://github.com/obra/superpowers/blob/main/skills/subagent-driven-development/SKILL.md)
- [GSD verification contract](https://github.com/open-gsd/gsd-core/blob/next/docs/reference/planning-artifacts.md)
