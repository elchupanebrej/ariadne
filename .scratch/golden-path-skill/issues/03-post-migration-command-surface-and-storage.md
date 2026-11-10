# Post-Migration Command Surface and Storage Invariants

Type: research
Status: resolved
Labels: wayfinder:research

## Question

What is the exact post-migration CLI command surface, flag set, and storage directory layout for the composition coordinator and navigation engine under `ariadne metis`, and how does it map to the pre-migration `evolution-lab` invocations in `handoff.md`?

## Context

The upstream framework naming audit (`.scratch/framework-naming-audit/spec.md`) has completed and merged (commit `964ec2ed`). The `evolution-lab` binary was deleted, operational commands were consolidated under `ariadne metis compose` and `ariadne metis nav`, and the storage root was moved from `.harness-lab/` to `.ariadne/metis/`.

Research scope:
1. Inspect `src/metis/cli/compose.ts` and `src/metis/cli/nav.ts` to construct the definitive command mapping table:
   - `evolution-lab sync` ➔ `ariadne metis sync`
   - `evolution-lab compose <action>` ➔ `ariadne metis compose <action>`
   - `evolution-lab nav <action>` ➔ `ariadne metis nav <action>`
2. Inspect storage constants in `src/metis/` to verify default artifact locations:
   - Snapshots: `.ariadne/metis/snapshots/`
   - Composition runs: `.ariadne/metis/composition/`
   - Navigation: `.ariadne/metis/navigation/`
   - Generations: `.ariadne/metis/generations/`
3. Document exact candidate compilation isolation constraints:
   - `ariadne metis nav candidate compile` output path restrictions (must not output directly into `.agents/skills`).

## Answer

Research confirmed against HEAD (`964ec2ed`) across `src/cli/commands/metis.ts`, `src/metis/cli/compose.ts`, `src/metis/cli/nav.ts`, and `src/metis/ingestion/storage.ts`:

### 1. Command Mapping (`handoff.md` ➔ `ariadne metis`)
- `evolution-lab --help` ➔ `ariadne metis --help`
- `evolution-lab sync --repo <slug> --commit <sha>` ➔ `ariadne metis sync --repo <slug> --commit <sha>`
- `evolution-lab compose start --request <file> --out <analysis-root>` ➔ `ariadne metis compose start --request <file> --out <analysis-root>` (`--out` is required on start)
- `evolution-lab compose status --run <id> --out <dir>` ➔ `ariadne metis compose status --run <id> [--out <dir>]` (`--out` defaults to `.ariadne/metis/composition`)
- `evolution-lab compose prepare --run <id> --stage <stage>` ➔ `ariadne metis compose prepare --run <id> --stage <stage>` (allowed: `S01|S02|S03|S04|S07|S08|S09`)
- `evolution-lab compose show --request <id>` ➔ `ariadne metis compose show --request <id> [--page <n>]`
- `evolution-lab compose submit --run <id> --submission <file>` ➔ `ariadne metis compose submit --run <id> --submission <file>`
- `evolution-lab compose continue --run <id>` ➔ `ariadne metis compose continue --run <id>`
- `evolution-lab compose compile --run <id>` ➔ `ariadne metis compose compile --run <id>`
- `evolution-lab compose trial-plan --plan <file>` ➔ `ariadne metis compose trial-plan --plan <file>`
- `evolution-lab compose submit-receipts --run <id> --plan <p> --executions <e> [--qualitative <q>]` ➔ `ariadne metis compose submit-receipts --run <id> --plan <p> --executions <e> [--qualitative <q>]`
- `evolution-lab compose verify-fidelity --run <id> --realizations <r> --semantic <s> --differential <d>` ➔ `ariadne metis compose verify-fidelity --run <id> --realizations <r> --semantic <s> --differential <d>`
- `evolution-lab compose workflow-proposal --proposal <file>` ➔ `ariadne metis compose workflow-proposal --proposal <file>`
- `evolution-lab compose seal --input <file>` ➔ `ariadne metis compose seal --input <file> [--storage-root .ariadne/metis]`
- `evolution-lab compose activate --generation <id> --generation-root <dir> --workspace-root <dir> --expected-active <id|none>` ➔ `ariadne metis compose activate --generation <id> --generation-root .ariadne/metis/generations --workspace-root <ws> --expected-active <id|none> [--git-policy not-required]`
- `evolution-lab nav candidate compile --run <id> --workspace-root . --overlay-id <id> --out <isolated-dir>` ➔ `ariadne metis nav candidate compile --run <id> --workspace-root . --overlay-id <id> --out <isolated-dir>`
- `evolution-lab nav (open|catalog|show|recommend|route|load|next)` ➔ `ariadne metis nav <action> (--generation <id> | --candidate-manifest <path>)` (requires exactly one of `--generation` or `--candidate-manifest`)

### 2. Default Storage Layout (`DEFAULT_METIS_STORAGE_DIR = ".ariadne/metis"`)
- `snapshots/`: Ingested snapshots (`<framework_id>/<commit_sha>/snapshot-manifest.json` and `source.tar`, plus `git-bare/`).
- `composition/`: Coordinator CAS (`cas/<xx>/<sha256>`) and runs (`runs/<run_id>/status.json`).
- `navigation/`: Canonical relative projections (`master-path.json`, `skill-catalog.json`, `generation-manifest.json`).
- `generations/`: Sealed approved closures (`<generation-digest>/approval.json`, `accepted-run.json`, `cas/`, `projection/`).

### 3. Candidate Isolation Invariants (`nav candidate compile`)
- Output path (`--out`) **must** be an isolated directory outside the live `.agents/skills` namespace and distinct from `workspaceRoot`. If `--out` points inside `.agents/skills` or equals workspace root, throws `CANDIDATE_ROOT_NOT_ISOLATED`.
- Refuses to overwrite an existing directory (`CANDIDATE_OUTPUT_EXISTS`).
- Uses exclusive lock `${outputRoot}.candidate.lock` (`CANDIDATE_WRITE_CONFLICT`).
- Writes to staging tempdir and atomically renames; prevents path traversal escaping the staging root.
- Candidate manifests cannot be loaded into navigation tools once sealed under `generations/`.
