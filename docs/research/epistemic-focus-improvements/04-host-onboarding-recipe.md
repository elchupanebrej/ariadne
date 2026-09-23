# Host Onboarding Recipe

## Decision to make

Publish one verified installation and first-use recipe for one host. The first
recipe should prove skill discovery, graph creation, one evidence mutation, and
one continuation. It should not introduce an adapter framework.

## Why this improves the harness

Beads and Superpowers reduce adoption uncertainty with short, concrete setup
paths. Ariadne already packages a CLI and progressive skill, but a prospective
user has no host-specific path from installation to a visible epistemic result.
The missing part is orientation, not a broad runtime.

## Repository basis

`package.json` ships `.agents/skills/ariadne`; `scripts/link-skill.sh` provides
a local linking mechanism; `ariadne init`, `node`, `edge`, `status`, and
`report` are already public CLI operations. The recipe should use these existing
pieces and name their supported Node version.

## Smallest slice

Choose one actively used host after checking its current installation model.
Write a short document with prerequisites, exact install/link steps, a smoke
workspace, expected outputs, removal instructions, and one troubleshooting
branch. Add a CI or local smoke check only for commands that the recipe asks a
user to run.

## Acceptance and falsification

A fresh environment that knows only the recipe can reach the first
continuation without repository-relative assumptions. The work fails if it
requires a private path, hidden manual state, an unimplemented integration, or
claims the host is generally supported from one recipe.

## Sources

- [Landscape onboarding proposal](../agent-engineering-landscape-2026-09-11.md#prioritized-roadmap)
- [Beads IDE setup](https://github.com/gastownhall/beads/blob/main/docs/getting-started/ide-setup.md)
- [Superpowers](https://github.com/obra/superpowers)
