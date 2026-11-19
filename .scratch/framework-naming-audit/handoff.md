# Handoff: audit framework naming, command surface, and documentation coherence

## Goal

Audit the whole Ariadne framework and produce a single, coherent naming model for:
- the product/tool name,
- binaries and npm scripts,
- top-level commands, subcommands, and flags,
- domain entities (Metis, Daedalus, Chimera, Proteus, Talos, Moirai, Thread, Master Path, etc.),
- storage paths and generated artifact names,
- documentation titles and vocabulary,
- packaged skills and their names.

The audit must identify every place where requirements, documentation, and implementation diverge, then propose a canonical model and a non-breaking migration plan.

## Hard input from the user

The user's stated position:

> «Мы договаривались, что будет использоваться имя metis, а evolution-lab — не будет. Меня устраивает текущий подход концептуально, но мы обязаны давать имена инструментам, которые следуют общей логике и выглядят цельно.»

Treat this as a **hard naming constraint** for the recommendation:
- `metis` is the intended canonical public/tool name.
- `evolution-lab` must not remain the primary public framing.
- Names must form one coherent conceptual system, not a mix of historical layers.

The audit may still surface trade-offs (package rename, bin compatibility, docs churn), but it must not silently preserve `evolution-lab` as the canonical name.

## Repository state

- Repo: `/mnt/c/Users/bulky/Projects/ariadne`
- Current base: `main` = `integration/pipeline-and-environment-hardening` = `9b9deb8`
- `origin` has only `codex/first-version`; nothing has been pushed recently.
- 9p checkout: never run `git status`, un-cached `git diff`, `git commit`, `git stash`, `git clean -n`, `git add -A/./-u`, `git update-index --refresh`, `git ls-files -m/-d`. Use plumbing (`git diff-tree`, `git show --name-status`, `git ls-tree`, explicit `git add` + `write-tree`/`commit-tree`/`update-ref`).
- Verification contract: `npm run typecheck:src` and `npm run test:arch` for `src/` changes.

## Known divergences (starting evidence, not exhaustive)

### 1. `npm run assimilate` vs the implemented entry point

- `CONTEXT.md` (Continuous Assimilation Loop / Resumption Handshake sections) refers to `npm run assimilate --resume ...`.
- `package.json` has **no** `assimilate` script.
- Current implemented entry is `evolution-lab compose` (`src/evolution-lab/cli/compose.ts`, `src/cli/commands/metis.ts` for the remaining `ariadne metis` surface).

### 2. `metis digest` retirement vs Metis as the intended canonical name

- `docs/evolution-lab-cli.md` states `ariadne metis digest` and `ariadne digest` are retired and directs users to `evolution-lab compose`.
- `CONTEXT.md` defines Metis as the canonical knowledge reservoir/substrate and the user wants `metis` as the public name.
- Current `evolution-lab` framing therefore contradicts both the domain vocabulary and the user's decision.

### 3. Binary and package names

- `package.json`:
  - package name: `ariadne-reasoning`
  - bins: `ariadne -> dist/cli/index.js`, `evolution-lab -> bin/evolution-lab`
  - published files include `docs/evolution-lab-cli.md`
- Docs are titled "Evolution Lab CLI".
- The CLI has two top-level dispatch surfaces: `ariadne` (`src/cli/index.ts`) and `evolution-lab` (`src/evolution-lab/cli/index.ts`). `ariadne lab` forwards to the lab commands; `ariadne metis status` remains read-only.

### 4. Directory and storage naming

- Source directory: `src/evolution-lab/`.
- Storage root: `.harness-lab/` (not `.metis/`).
- `CONTEXT.md` describes `.harness-lab/substrate/...`, `.agents/generations/...`, `.agents/worktrees/talos-eval-*`, staging `.harness-lab/staging/<session-id>/`, `registry.json`, `master-thread.json`, etc. Some of these paths may not match the current composition CAS/mitigation paths.
- Current concrete paths used by the pipeline: `.harness-lab/snapshots/`, `.harness-lab/composition/`, `.harness-lab/navigation/{master-path,skill-catalog,generation-manifest}.json`, `.harness-lab/generations/`, `.agents/skills/`.

### 5. Command vocabulary mix

Current public/legacy surfaces observed:
- `evolution-lab sync|discover|analyze|validate|compare|reconstruct|visualize|synthesize|eval|daemon`
- `evolution-lab compose start|prepare|show|submit|continue|compile|seal|activate|recover|rollback|replay|migrate|status|rebase|trial-plan|submit-receipts|eval-summary|verify-fidelity|workflow-proposal`
- `evolution-lab nav version|open|catalog|show|recommend|route|load|next|example|inventory|candidate compile`
- legacy top-level `prepare`, `basis-prepare`, `core-prepare`, `roundtrip-prepare`, `submit`, `continue`, `replay`
- `ariadne lab`, `ariadne metis status`, `ariadne digest` (retired alias)
- `ariadne install`, `ariadne sync`, etc. in `src/cli/index.ts`

The audit must classify each as canonical, legacy alias, internal, or accidental, and check whether the name matches its behavior.

### 6. Entity vocabulary vs implementation

`CONTEXT.md` defines a Greek-taxonomy layer (Metis, Daedalus, Chimera, Proteus, Talos, Moirai, Ariadne's Thread). Implementation mostly uses functional names (`composition`, `navigation`, `workflow-selection`, `generation-seal`, `generation-activation`). The audit should decide which layer is public vocabulary, which is internal shorthand, and where a user-facing name is missing or inconsistent.

### 7. Documentation vs implementation claims

Check at minimum:
- `CONTEXT.md`
- `docs/evolution-lab-cli.md`
- `docs/TICKETS.md`
- `README.md`
- `AGENTS.md`
- `docs/adr/*`
- `.agents/skills/ariadne*/SKILL.md`
- `package.json` scripts and `bin`
- `src/cli/index.ts`, `src/evolution-lab/cli/index.ts`, `src/cli/commands/metis.ts`
- `.scratch/*/spec.md` and `.scratch/*/issues/*.md`

## Audit scope

### A. Inventory (mechanical)

Build a table of every user-facing name:

| Surface | Current name | Where declared | What it actually does | Classification |
|---|---|---|---|---|
| npm package | `ariadne-reasoning` | package.json | shipped package | ? |
| binary | `ariadne` | package.json bin | graph/CLI + install + lab/metis bridge | ? |
| binary | `evolution-lab` | package.json bin | legacy lab CLI | ? |
| npm script | `assimilate` | CONTEXT only | missing | ? |
| subcommand | `compose` | evolution-lab CLI | coordinator pipeline | ? |
| subcommand | `nav` | evolution-lab CLI | navigation protocol | ? |
| storage root | `.harness-lab` | code | state/CAS | ? |
| domain entity | Metis/Daedalus/... | CONTEXT | conceptual roles | ? |

Do the same for flags, scripts, storage artifacts, skill names, and doc titles. Use `rg` over `src/`, `docs/`, `.agents/skills/`, `.scratch/`, and `package.json`.

### B. Inconsistency analysis

For each item, answer:
1. Is the name used consistently in code, docs, and requirements?
2. Does the name describe the behavior, or a historical accident?
3. Is the same concept named differently in different layers?
4. Is the same name used for different concepts?
5. Is there a legacy alias without a deprecation path?
6. Does a documented command/script/path actually exist?
7. Does an implemented public command lack documentation?

### C. Canonical model

Produce a proposed naming model, for example:
- umbrella: Ariadne
- engine/substrate: Metis
- analysis engine: Daedalus (internal or public?)
- synthesis: Chimera
- projection: Proteus
- verification: Talos
- workflow weaving: Moirai
- outcome: Ariadne's Thread / Golden Path
- command root: `ariadne metis ...` (or `metis ...` as a standalone bin), with `evolution-lab` only as a legacy alias

Decide explicitly:
- Is `metis` a bin, a subcommand, or both?
- Which commands move under `metis`?
- Which internal module/directory names change (or stay internal)?
- Which storage paths change (rename vs compatibility symlink)?

### D. Migration plan

- Backwards-compatible aliases for published commands (`ariadne`, `evolution-lab`, old compose names).
- Deprecation messages and removal criteria.
- Documentation updates (all files in scope).
- Package/bin/files changes, if any.
- Test updates.
- A deterministic guard against future drift, e.g. an architecture test that asserts documented command names exist in the CLI surface and/or that `package.json` scripts and docs agree. Prefer one narrow invariant over a doc-lint system.

## Deliverables

1. `.scratch/<effort>/naming-inventory.md` — mechanical inventory.
2. `.scratch/<effort>/findings.md` — divergence report with file:line evidence.
3. `.scratch/<effort>/spec.md` or decision doc — canonical naming model and migration plan.
4. ADR under `docs/adr/` if the decision changes the domain/public model.
5. Tickets under `.scratch/<effort>/issues/` — tracer-bullet migration tickets with blocking edges.
6. Glossary updates in `CONTEXT.md` only where the canonical model changes; keep the glossary a glossary.

## Constraints

- Do not change production behavior while auditing.
- Do not break the published `ariadne` bin; keep `evolution-lab` working through an alias until a documented removal point.
- Documentation must stay in English (repo rule).
- No new lint framework, doc-linter, or CI job unless the audit proves a narrow invariant is necessary.
- Do not conflate tooling/environment concerns with domain vocabulary.

## Suggested skills for the next agent

Call the Skill tool for:
- `domain-modeling` — glossary/ADR and canonical vocabulary.
- `grill-me` or `grilling` — stress-test the naming decision with the user.
- `to-spec` — turn the audit conclusion into a spec.
- `to-tickets` — split the migration into a blocked task graph.
- `wayfinder` — if the naming decision spans more than one session.
- `code-review` — review the migration diff.
- `ariadne` — if the naming decision is itself epistemically uncertain.

## Context pointers

- This handoff: `/tmp/ariadne-framework-naming-audit-handoff.md`
- Golden-path skill handoff: `/tmp/ariadne-golden-path-skill-handoff.md`
- Issue tracker conventions: `docs/agents/issue-tracker.md`
- Domain docs layout: `docs/agents/domain.md`
- Git on 9p: `docs/agents/git-plumbing.md`
- Repo instructions: `AGENTS.md`
