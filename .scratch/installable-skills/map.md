# Wayfinder map: Installable Ariadne skills

Label: wayfinder:map

## Destination

A third-party user installs the full Ariadne skill set with one command from a public repository — via `npx skills add <owner>/<repo>@<skill>` or `npx ariadne install` (a CLI subcommand that lays skills into `.agents/skills` and `~/.agents/skills`) — and gets a working bundle: skills + CLI. The map leads to the state where all decisions are made and both channels are published, leaving only the subcommand implementation to build.

## Notes

- Domain: distribution of agent skills (the skills.sh ecosystem) + an npm package with a CLI.
- Standing preference: **all documentation in this repository is written in English** — including this map, its tickets, and any answers recorded on them.
- Decisions made while charting: both channels (skills.sh + npm); installation is a bundle (all-or-nothing); keep the existing public tree as the curated baseline for the next sync and review new `.scratch` paths individually; install targets are only `.agents/skills` and `~/.agents/skills`; installable units are the Skill Bundle — our own skills only, `ariadne` + `ariadne-prime` (settled in tickets 04 and 05). The earlier "whole skill set" wording is void: `codebase-design`, `grilling`, and `domain-modeling` are external skills from [mattpocock/skills](https://github.com/mattpocock/skills) (MIT, (c) 2026 Matt Pocock) — detected, never renamed, edited, or shipped; `methodize-harness` is deleted; `methodize` and `methodize-ariadne` are ours but stay out until their portability fixes land.
- Known facts: the repository is public at [GitHub](https://github.com/elchupanebrej/ariadne/tree/codex/first-version); the published tree declares MIT and includes a README `Install` section plus a curated `.scratch` baseline; the local branch is 70 commits ahead; npm package is `ariadne-reasoning` (published, not `private: true`); the `ariadne` skill requires the CLI (`ariadne report`, `.ariadne/` state); `.scratch/` is tracked and not gitignored. The root v5 spec is referenced by `docs/TICKETS.md`, and the root v4 spec is still referenced by a published v4-derived spec.
- Skills per ticket type: research → "research"; grilling → "grilling" + "domain-modeling"; prototype → "prototype".
- Plan-don't-do: implementing the `install` subcommand is post-map work; the map ends with a specification and published channels. That specification now exists at [spec.md](spec.md), and the buildable tickets are `issues/10`–`issues/16` (`Status: ready-for-agent`). Wayfinder tickets are `issues/01`–`issues/09`; the implementation series is numbered from 10 so the two cannot be confused.

## Decisions so far

<!-- the index — one line per closed ticket: enough to judge relevance, then zoom the link for the detail the ticket holds -->

- [skills.sh mechanics](issues/01-skills-sh-mechanics.md) — a skill is just a directory with a `SKILL.md` (frontmatter only), multi-skill repos are the norm; the skills CLI itself writes into `.agents/skills`; no versions — tree-SHA in a lockfile, updates via `npx skills update`; listing on skills.sh is automatic from a public repo.
- [npm delivery](issues/02-npm-delivery.md) — the name `ariadne` is taken by an abandoned 2014 package; install scripts are blocked by default (npm 12 / pnpm / yarn) → CLI must work without postinstall; first publish needs verified email + 2FA, `--access public`.
- [Public repository hygiene](issues/03-public-repo-hygiene.md) — keep MIT and the published tree as the baseline for a curated next sync; retain v4/v5 while referenced; preserve public history after a limited scan found no high-confidence common credential formats.
- [Portability of the methodize skills outside this repository](issues/09-teach-skills-portability.md) — all three need edits; the shared breakage vector is repo-root-relative paths; `methodize-ariadne` breaks worst (~20 paths + a call into the repo's build output).
- [Contract of the `ariadne install` subcommand](issues/04-install-subcommand-contract.md) — `install` copies the Skill Bundle (`ariadne` + `ariadne-prime`) out of the npm package into `.agents/skills` (default) or `~/.agents/skills` (`--global`); never a symlink, never fetched from git; idempotent by content with preflight of every bundle target, `--force` for conflicts; `--check` reports match/mismatch/missing/foreign without writing; `SKILL.md` gains a hard CLI guard at the artifact surface.
- [Names: npm package, GitHub repo, skills](issues/05-names-and-ids.md) — npm is `ariadne-reasoning`, GitHub is `elchupanebrej/ariadne`, both already in force and final; our skills keep their names; external skills from mattpocock/skills keep their names and their content — detected only, never renamed, edited, or shipped. Provenance corrections applied to `package.json`, `LICENSE`, `grilling`, and the pack/canonical tests.
- [Fix the user-facing installation story](issues/08-install-quickstart-copy.md) — the bundle is symmetric: each half pulls the other in and reports the other's absence loudly. The skill offers install options and never executes; the agent asks; project-scoped by default; no scripts in skills. README leads with npm (`npm install ariadne-reasoning` + `npx ariadne install`), then skills.sh with exact slugs `@ariadne`/`@ariadne-prime`; skills.sh page gains a "requires the CLI" line; update story covers both channels and points drift at `install --check`; `ariadne status` gains a skill-bundle block.

## Not yet specified

<!-- see "Fog of war": in-scope fog you can't ticket yet; graduates as the frontier advances -->

- CI-based publishing automation (npm on tag, skills.sh sync) — can only be pinned down after the first manual publishes.
- Bundle versioning policy for users (how to tell "skills updated but CLI didn't") — answered by tickets 04 and 08: `ariadne install --check` reports match/mismatch per skill by content comparison, and the README update story names that command as the drift detector. Nothing left to specify.

## Out of scope

<!-- see "Out of scope": work ruled beyond the destination; closed, never graduates -->
