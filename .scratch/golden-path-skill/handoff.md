# Handoff: `ariadne-*` skill for digesting skill groups into the Golden Path

## Goal

Create one new skill in the `ariadne*` namespace (working name: `ariadne-golden-path`; alternative after the naming audit: `ariadne-metis`) that lets an agent run the entire "several skill groups → Ariadne's Thread / Golden Path" pipeline **without re-exploring the codebase**.

The skill must be an executable playbook, not a conceptual essay: exact commands, stage order, required inputs, artifacts, decision points, failure modes, and where to find schema examples.

## Repository state

- Repo: `/mnt/c/Users/bulky/Projects/ariadne`
- Current base: `main` = `integration/pipeline-and-environment-hardening` = `9b9deb8`
- No push has been performed; `origin` has only `codex/first-version`.
- The root checkout is on the 9p `/mnt/c` mount. Never run `git status`, un-cached `git diff`, `git commit`, `git stash`, `git clean -n`, `git add -A/./-u`, `git update-index --refresh`, `git ls-files -m/-d`. Use explicit `git add <paths>` + `git write-tree` → `git commit-tree` → `git update-ref`, and `git diff-tree` / `git show --name-status`.
- Verification contract: changes under `src/` require `npm run typecheck:src` and `npm run test:arch`.

## Critical dependency: naming audit

The upstream naming audit is now specified at `.scratch/framework-naming-audit/spec.md` (approved), with execution tickets `issues/08`–`issues/11`. It establishes **`metis` as the canonical tool name and `evolution-lab` as retired public framing**. Do not start this skill until `/implement-spec .scratch/framework-naming-audit/spec.md` has landed, because the command surface below is the pre-migration one. Until then:

- Write the skill against the **current** command surface (`evolution-lab compose`, `evolution-lab nav`) but include a short "command mapping" table so a rename to `ariadne metis ...` is a one-place edit.
- Do not bake `evolution-lab` into the skill's name, title, or conceptual vocabulary. Use "Metis composition pipeline" and "Ariadne's Thread / Golden Path" as the concepts.
- If the audit lands before this skill is written, target the new canonical commands directly and keep the old spellings only as aliases.

## Deliverable

1. Create `.agents/skills/ariadne-golden-path/SKILL.md` (or the final name chosen with the audit) with valid frontmatter:
   - `name: ariadne-golden-path`
   - `description:` trigger-oriented, mentioning multiple skill corpora/groups, assimilation/composition, Ariadne's Thread, Golden Path, and the need for external semantic judgments.
2. Add the skill to `src/skills/skill-bundle.ts` → `SKILL_BUNDLE`. This is the single inventory that drives `package.json` `files`, the install surface, and `scripts/pack-smoke.mjs`; do not edit the manifest list by hand.
3. Add the skill to the router list in `.agents/skills/ariadne/SKILL.md` (the router section) so it is discoverable. The bundle inventory test derives routed skills from that file.
4. Include a self-contained playbook with the sections below.
5. Verify:
   - `npx vitest run tests/e2e/installable-skills-10-bundle-inventory.test.ts --testTimeout 15000`
   - `npm run typecheck:src`
   - `npm run test:arch`
   - Skill frontmatter parses and `SKILL_BUNDLE`/`package.json` agree.

## Research already done — do not re-explore

### Terminology

- **Metis** = the canonical knowledge reservoir / digestion substrate (the user's preferred public name).
- **Daedalus** = former Evolution Lab; decomposition/analysis engine.
- **Chimera** = synthesis of modal semantic cores.
- **Proteus** = reconstruction/projection into micro-skills and macro-workflows.
- **Talos** = verification harness and architecture oracles.
- **Moirai** = workflow synthesis/pruning, produces **Ariadne's Thread**.
- **Ariadne's Thread / Golden Path** = the selected canonical workflow graph + FSM, persisted as Thread v3, projected as the **Master Path**.
- See `CONTEXT.md` for the full taxonomy.

### The actual pipeline

There is **no one-shot command** and **no LLM in the CLI**. The CLI is a deterministic coordinator: it prepares work requests, validates typed submissions/receipts, hashes immutable artifacts, and publishes stages. Semantic judgments and trial evidence must be supplied externally (LLM judge, host execution).

Stages (`src/evolution-lab/composition/types.ts`):

| Stage | Meaning | How it is produced |
|---|---|---|
| S00 | Source inventory pinned to immutable snapshots | `compose start` |
| S01 | Atomization into B1–B9 atoms | `compose prepare S01` → `submit` |
| S02 | Basis audit | `compose prepare S02` → `submit` |
| S03 | Relations / accepted shared core | `compose prepare S03` → `submit` |
| S04 | Accepted composition plan | `compose prepare S04` → `submit` |
| S05 | Shared bundles + source realizations | `compose compile` / `compose continue` |
| S06 | Source-fidelity comparison | `compose trial-plan` + `compose submit-receipts` |
| S07 | Workflow candidate proposals | `compose prepare S07` → `submit` |
| S08 | Comparative trials (Pareto) | `compose prepare S08` → submit plans/receipts |
| S09 | Selection + Thread v3 | `compose prepare S09` → `submit` |
| S10 | Navigation projection (Master Path, catalog, manifest) | `nav candidate compile` |
| S11 | Generation seal / approval | `compose seal` |
| S12 | Activation/materialization | `compose activate` |

`compose prepare` only accepts `S01|S02|S03|S04|S07|S08|S09`. S05/S06/S10 are not prepare stages.

### Exact command surface (current)

Build first:

```sh
npm ci
npm run build
node bin/evolution-lab --help
```

Register and pin each skill group:

```sh
node bin/evolution-lab sync --repo <registry-slug> --commit <full-sha>
```

`sync` creates/uses `.harness-lab/registry.json`; snapshots land in `.harness-lab/snapshots/<framework-id>/<sha>/` with `snapshot-manifest.json` and `source.tar`. `compose start` reads these directly (`src/evolution-lab/composition/inventory.ts:84`).

Start a run with N groups:

```json
{
  "sources": [
    { "framework_id": "fmk:group-a", "commit_sha": "<sha>" },
    { "framework_id": "fmk:group-b", "commit_sha": "<sha>" }
  ],
  "out_dir": ".harness-lab/composition"
}
```

```sh
node bin/evolution-lab compose start --request request.json --out .harness-lab/composition
```

Drive the stage loop:

```sh
node bin/evolution-lab compose status --run <run-id> --out .harness-lab/composition --json
node bin/evolution-lab compose prepare --run <run-id> --stage S01 --out .harness-lab/composition --json
node bin/evolution-lab compose show --request <request-id> --out .harness-lab/composition --json
# external judge/agent reads the request, writes a WorkSubmission JSON
node bin/evolution-lab compose submit --run <run-id> --submission submission.json --out .harness-lab/composition --json
node bin/evolution-lab compose continue --run <run-id> --out .harness-lab/composition --json
```

Repeat for S02, S03, S04. Then `compose continue`/`compose compile` produces S05 bundles and realizations.

S06: freeze a source-fidelity trial plan, execute it externally, submit receipts:

```sh
node bin/evolution-lab compose trial-plan --plan plan.json --json
node bin/evolution-lab compose submit-receipts --run <run-id> --plan plan.json --executions executions.json [--qualitative qualitative.json] --json
node bin/evolution-lab compose verify-fidelity --run <run-id> --realizations <file> --semantic <file> --differential <file> --json
```

S07–S09:

```sh
node bin/evolution-lab compose prepare --run <run-id> --stage S07 ...
node bin/evolution-lab compose submit  --run <run-id> --submission workflow-proposals.json ...
node bin/evolution-lab compose prepare --run <run-id> --stage S08 ...
node bin/evolution-lab compose submit  --run <run-id> --submission trial-plans.json ...
node bin/evolution-lab compose submit  --run <run-id> --submission trial-receipts.json ...
node bin/evolution-lab compose prepare --run <run-id> --stage S09 ...
node bin/evolution-lab compose submit  --run <run-id> --submission selection.json ...
```

S09 rules (`src/evolution-lab/composition/workflow-selection.ts:1838`):
- `select_default` requires a Pareto-supported default, per-profile rationales, source-contribution accounting, and retained alternatives.
- If evidence is inconclusive/dominated, use `request_product_decision` with a concrete question, context, and at least two options.
- No scalar ranking and no unsupported superiority claims.

Project S10 and get the candidate Golden Path:

```sh
node bin/evolution-lab nav candidate compile \
  --run <run-id> \
  --analysis-root .harness-lab/composition \
  --workspace-root . \
  --overlay-id <overlay-id> \
  --namespace .agents/skills \
  --out /tmp/golden-candidate \
  --json
```

Outputs include `<out>/.harness-lab/navigation/master-path.json`, `skill-catalog.json`, `generation-manifest.json`, and materialized skill files. Candidate mode is isolated and unapproved.

Retrieve/route the path:

```sh
MANIFEST=/tmp/golden-candidate/.harness-lab/navigation/generation-manifest.json
node bin/evolution-lab nav open      --candidate-manifest "$MANIFEST" --json
node bin/evolution-lab nav catalog   --candidate-manifest "$MANIFEST" --json
node bin/evolution-lab nav recommend --candidate-manifest "$MANIFEST" --task task.json --json
node bin/evolution-lab nav route     --candidate-manifest "$MANIFEST" --task task.json --json
node bin/evolution-lab nav next      --candidate-manifest "$MANIFEST" --request request.json --json
node bin/evolution-lab nav load      --candidate-manifest "$MANIFEST" --bundle <ref> --bindings bindings.json --json
```

`nav route` needs a task with capability requirements and context; `operation: "automatic"` requires `--authorize-automatic`.

Seal and activate:

```sh
node bin/evolution-lab compose seal --input seal-input.json --out .harness-lab/composition --storage-root .harness-lab --json
node bin/evolution-lab compose activate \
  --generation <generation:id> \
  --generation-root .harness-lab/generations \
  --workspace-root <isolated-root> \
  --expected-active none \
  --git-policy not-required \
  --out .harness-lab/composition \
  --storage-root .harness-lab \
  --json
```

Then route the approved path:

```sh
node bin/evolution-lab nav route --generation <generation:id> --task task.json --json
```

### Seal prerequisites (`src/evolution-lab/composition/generation-seal.ts:1247`)

Seal input fields: `run_id`, `candidate_manifest`, `snapshot_root`, `generation_root`, `host_pilot`, `candidate_gate_report` (optional), `completion_evidence`, `passthrough_skill_slugs`.

Before seal:
- S10 must be published by `nav candidate compile`.
- S11 approval policy (`stage_roots.S11_policy`) must already exist; it is configured through the API (`updateCompositionApprovalPolicy`), not a documented compose subcommand.
- A host-pilot submission and current lifecycle completion evidence must exist.
- `compose status --json` exposes `completion_report` with R01–R10; a successful command does not mean the run is complete/approved/active.

### Where to find schema examples

Do not invent submission shapes from scratch. Use these as executable examples:
- `tests/evolution-lab/composition-*.test.ts` (coordinator stage submissions, selections, receipts)
- `tests/evolution-lab/generation-activation.test.ts`
- `tests/evolution-lab/navigation-projection.test.ts`
- `tests/evolution-lab/accepted-thread-navigation-projection.test.ts`
- `.scratch/shared-core-synthesis-redesign/evidence/s12-activation-pilot-runner.ts` (end-to-end pilot runner)
- `docs/evolution-lab-cli.md` (command grammar and retirement notes)

### Key file map

- CLI: `src/evolution-lab/cli/compose.ts`, `src/evolution-lab/cli/nav.ts`
- Coordinator: `src/evolution-lab/composition/coordinator.ts`
- S07: `src/evolution-lab/composition/workflow-proposals.ts`
- S08/S09: `src/evolution-lab/composition/workflow-selection.ts`
- Seal/activation: `src/evolution-lab/composition/generation-seal.ts`, `generation-activation.ts`
- Navigation: `src/evolution-lab/navigation/accepted-thread-projection.ts`, `accepted-thread-routing.ts`, `projection.ts`
- Storage: `.harness-lab/snapshots/`, `.harness-lab/composition/`, `.harness-lab/navigation/`, `.harness-lab/generations/`
- Docs: `docs/evolution-lab-cli.md`, `CONTEXT.md`

### Gotchas to encode in the skill

- `analyze --enable-llm` is rejected. All semantic judgments are external `WorkSubmission`s.
- `synthesize`, `reconstruct`, `workflow-proposal` produce proposals (`accepted: false`), not accepted results.
- `compose prepare` does not support S05/S06/S10.
- Candidate mode cannot approve, seal, activate, or establish host execution evidence.
- Approved mode revalidates the immutable generation closure on every navigation call; approval ≠ activation.
- `nav candidate compile` requires the candidate output root to be outside the live `.agents/skills` namespace and requires the workspace passthrough inventory digest to match.
- S09 must not claim a default without Pareto support; otherwise it must request a product decision.
- Old `ariadne metis digest` / `ariadne digest` are retired; `npm run assimilate` in `CONTEXT.md` does not exist in `package.json`. The current entry is the composition coordinator (subject to the naming audit).
- Never run working-tree git porcelain on this 9p checkout.

## Suggested skills for the next agent

Call the Skill tool for:
- `writing-for-agents` — author the SKILL.md for agent consumption.
- `to-spec` — if a spec/ticket is needed before implementation.
- `tdd` — if adding/changing inventory code or tests.
- `code-review` — review the new skill and packaging changes.

## Context pointers

- This handoff: `.scratch/golden-path-skill/handoff.md`
- Upstream naming audit: `.scratch/framework-naming-audit/spec.md`, `.scratch/framework-naming-audit/map.md`, `docs/adr/0035-canonical-framework-naming-and-metis-alignment.md`
- Spec/issue tracker conventions: `docs/agents/issue-tracker.md`
- Verification contract: `AGENTS.md`
- Git on 9p: `docs/agents/git-plumbing.md`
