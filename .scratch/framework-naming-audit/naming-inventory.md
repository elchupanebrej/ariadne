# Ariadne Framework Mechanical Naming Inventory

**Date:** 2026-11-09  
**Source:** Mechanical audit of codebase, CLI definitions, schemas, documentation, and package metadata.  
**Related Ticket:** [01-mechanical-naming-inventory.md](issues/01-mechanical-naming-inventory.md)

---

## Executive Summary

1. **Package vs Binaries Skew:**
   - Package name is `ariadne-reasoning` (v0.2.0).
   - Declares two binaries in `package.json`: `ariadne` (`dist/cli/index.js`) and `evolution-lab` (`bin/evolution-lab`).
   - Binary versions skew: `ariadne --version` reports `0.2.0` (`CLI_VERSION` in `src/cli/contract.ts:7`), while `evolution-lab --help` reports `Evolution Lab 1.0.0` (`src/evolution-lab/cli/runner.ts:32`).
2. **Command Layering & Semantic Fragmentation:**
   - `ariadne` exports 28 direct commands, plus aliases (`narrative` → `narrate`, `lab` → `evolution-lab`, `digest` → retired error, `resume-assimilation` → `ariadne metis resume-assimilation`).
   - `ariadne metis digest` and `ariadne digest` are retired legacy commands that fail fast directing users to `evolution-lab compose`.
   - `evolution-lab` contains 17 top-level commands, 9 retired/disabled command stubs (`submit`, `continue`, `basis-submit`, etc. exiting with code 2), and deeply nested command sub-trees under `compose` (19 subcommands) and `nav` (11 subcommands).
   - `ariadne lab <subcommand>` acts as a pass-through bridge to `runEvolutionLabCli`.
3. **Mythological Taxonomy in Docs vs Code:**
   - `CONTEXT.md` describes a 7-deity Greek pantheon (Ariadne, Metis, Daedalus, Chimera, Proteus, Talos, Moirai) + Ariadne's Thread / Golden Path.
   - In code:
     - **Ariadne**: Canonical top-level package, CLI, and epistemic graph engine (`EpistemicGraph`).
     - **Metis**: Conceptual substrate engine (`MetisSubstrateEngine` in `src/evolution-lab/substrate/engine.ts`), CLI namespace (`ariadne metis`), but **zero** `.metis` directories exist on disk.
     - **Daedalus**: Mentioned in `CONTEXT.md` as the AST decomposition engine, but in code the decomposition engine is `UnifiedAstParser` / `DecompositionEngine` (`src/evolution-lab/extraction/`). The name `Daedalus` only exists in code as `DaedalusContextInferer` (`src/evolution-lab/reconstruction/context-inferer.ts`).
     - **Chimera**: Implemented as `ChimeraSynthesisEngine` (`src/evolution-lab/synthesis/chimera.ts`).
     - **Proteus**: Implemented as `ProteusCommandDispatcher` (`src/evolution-lab/reconstruction/proteus-dispatcher.ts`) and `ProteusProjectionTableSchema` (`src/evolution-lab/reconstruction/proteus-schema.ts`).
     - **Talos**: Implemented as verification harness (`TalosVerificationHarness` in `src/evolution-lab/talos/engine.ts`), barrier (`TalosBarrierVerification`), and CLI command (`ariadne talos`).
     - **Moirai**: Implemented as threading engine (`MoiraiThreadingEngine` in `src/evolution-lab/reconstruction/moirai-engine.ts`) generating `master-thread.json`.
     - **Ariadne's Thread / Master Thread / Golden Path**: Conceptual workflow rendered as `master-thread.json` and navigation projection `master-path.json`.
4. **Storage Roots Inconsistency:**
   - `.ariadne/`: Canonical storage root for Epistemic Graph (`GRAPH.jsonl`, `cards/`, `backups/`).
   - `.harness-lab/`: Hardcoded default storage root for Evolution Lab snapshots, substrate, daemon, and composition runs (`DEFAULT_HARNESS_LAB_DIR = ".harness-lab"`). This retains the pre-rename project name `harness-lab`.
   - `.agents/`: Portable agent skills (`.agents/skills/`) and immutable generation deployment root (`.agents/generations/<gen_id>/`, `.agents/active`).
   - `.metis/`: **Missing / Non-existent on disk.** Substrate data is stored in `.harness-lab/substrate/`.
5. **Documentation Drift & Ghost Scripts:**
   - `CONTEXT.md` line 126 refers to `npm run assimilate --resume <session-id> --submission <judgment.json>`, but no `assimilate` script exists in `package.json`.

---

## 1. NPM Package, Binaries, and Scripts

| Item | Type | Declared Location | Target / Implementation | Classification | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `ariadne-reasoning` | Package Name | `package.json:2` | Root module | **Canonical** | Published package name on npm registry |
| `0.2.0` | Package Version | `package.json:3` | Package manifest | **Canonical** | Matches `CLI_VERSION` in `src/cli/contract.ts:7` |
| `bin.ariadne` | Binary | `package.json:15` | `dist/cli/index.js` | **Canonical** | Primary CLI for epistemic reasoning & governance |
| `bin.evolution-lab` | Binary | `package.json:16` | `bin/evolution-lab` | **Canonical** | Secondary standalone binary for skill synthesis & decomposition |
| `build` | NPM Script | `package.json:61` | `tsc -p tsconfig.build.json` | **Canonical** | Compiles TypeScript source to `dist/` |
| `typecheck` | NPM Script | `package.json:62` | `tsc --noEmit` | **Canonical** | Type checking across all workspaces/tests |
| `pretest` | NPM Script | `package.json:63` | `npm run build` | **Canonical** | Lifecycle hook ensuring fresh dist before test |
| `test` | NPM Script | `package.json:64` | `vitest run --testTimeout 15000` | **Canonical** | Standard test runner |
| `verify` | NPM Script | `package.json:65` | `npm run typecheck && npm test` | **Canonical** | CI/pre-commit verification |
| `test:arch` | NPM Script | `package.json:66` | `vitest run tests/architecture --testTimeout 15000` | **Canonical** | Architectural invariant suite (ADR-0017 engine isolation, Kahn DAG) |
| `extract-graph` | NPM Script | `package.json:67` | `node scripts/run-product-lifecycle.mjs` | **Canonical** | Product lifecycle epistemic graph generator |
| `docs:build` | NPM Script | `package.json:68` | `node scripts/build-nine-operations-html.mjs` | **Canonical** | Builds 9-operations HTML documentation |
| `docs:check` | NPM Script | `package.json:69` | `node scripts/build-nine-operations-html.mjs --check` | **Canonical** | Verifies HTML documentation freshness |
| `docs:test` | NPM Script | `package.json:70` | `npm run docs:check && node scripts/test-nine-operations-html.mjs` | **Canonical** | Tests generated documentation markup |
| `skills:link` | NPM Script | `package.json:71` | `bash scripts/link-skill.sh` | **Canonical** | Symlinks agent skills into user environment |
| `pack:smoke` | NPM Script | `package.json:72` | `node scripts/pack-smoke.mjs` | **Canonical** | Tarball packaging verification smoke test |
| `prepack` | NPM Script | `package.json:73` | `npm run build` | **Canonical** | Pre-publish packaging hook |
| `benchmark` | NPM Script | `package.json:74` | `tsx scripts/run-benchmark.mjs` | **Canonical** | Runs epistemic graph performance benchmark |
| `benchmark:corpus` | NPM Script | `package.json:75` | `tsx scripts/run-benchmark-corpus.mjs` | **Canonical** | Runs synthetic benchmark corpus |
| `benchmark:local` | NPM Script | `package.json:76` | `tsx scripts/run-local-preflight.mjs` | **Canonical** | Preflight benchmark runner for developer workstations |
| `release:check-notes` | NPM Script | `package.json:77` | `node scripts/check-release-notes.mjs` | **Canonical** | Validates release note formatting |
| `release:preflight-evidence`| NPM Script | `package.json:78` | `node scripts/write-release-preflight-evidence.mjs`| **Canonical** | Captures preflight verification evidence |
| `release:postcheck` | NPM Script | `package.json:79` | `node scripts/verify-published-release.mjs` | **Canonical** | Post-publish verification against npm registry |
| `release:evidence` | NPM Script | `package.json:80` | `node scripts/assemble-release-evidence.mjs` | **Canonical** | Assembles final signed release evidence bundle |
| `npm run assimilate` | NPM Script | `CONTEXT.md:126` | _None (missing)_ | **Missing** | Documented in `CONTEXT.md` but not declared in `package.json` |

---

## 2. CLI Commands, Subcommands, and Flags

### 2.1 `ariadne` CLI Surface (`dist/cli/index.js`, entry: `src/cli/index.ts`)

| Command / Subcommand | Arguments & Flags | Provenance (File:Line) | Classification | Description / Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `ariadne init` | `[--root <path>]` | `src/cli/index.ts:93`<br>`src/cli/commands/init.ts:36` | **Canonical** | Initializes a new `.ariadne/` epistemic graph workspace |
| `ariadne install` | `[--global] [--check]` | `src/cli/index.ts:94`<br>`src/cli/commands/install.ts:10` | **Canonical** | Unpacks packaged skills into `.agents/skills` or checks drift |
| `ariadne status` | `[FRAME-id] [--format json] [--json]` | `src/cli/index.ts:64`<br>`src/cli/commands/status.ts:18` | **Canonical** | Inspects graph status, open questions, and next continuation |
| `ariadne node add` | `<type> <id> --title <title> --payload <json>` | `src/cli/index.ts:65`<br>`src/cli/commands/node.ts:163` | **Canonical** | Appends a typed proposition node to graph journal |
| `ariadne node update` | `<id> [--title <title>] --payload <json>` | `src/cli/index.ts:65`<br>`src/cli/commands/node.ts:167` | **Canonical** | Updates existing proposition payload |
| `ariadne node get` | `<id>` | `src/cli/index.ts:65`<br>`src/cli/commands/node.ts:164` | **Canonical** | Fetches node record by ID |
| `ariadne node list` | `[--type <type>] [--provenance <prov>]` | `src/cli/index.ts:65`<br>`src/cli/commands/node.ts:165` | **Canonical** | Lists nodes matching type or provenance filters |
| `ariadne node remove` | `<id>` | `src/cli/index.ts:65`<br>`src/cli/commands/node.ts:166` | **Canonical** | Tombstones a node in the append-only journal |
| `ariadne edge add` | `<from_id> <relation> <to_id>` | `src/cli/index.ts:66`<br>`src/cli/commands/edge.ts:84` | **Canonical** | Adds a directed typed relation between nodes |
| `ariadne edge remove` | `<from_id> <relation> <to_id>` | `src/cli/index.ts:66`<br>`src/cli/commands/edge.ts:87` | **Canonical** | Removes a directed typed relation |
| `ariadne edge list` | `[--from <id>] [--to <id>] [--relation <rel>]`| `src/cli/index.ts:66`<br>`src/cli/commands/edge.ts:86` | **Canonical** | Queries edge relations matching filters |
| `ariadne waive` | `<node-id> --by <decision-id>` | `src/cli/index.ts:69`<br>`src/cli/commands/waive.ts:6` | **Canonical** | Waives an open contradiction or obligation |
| `ariadne supersede` | `<node-id> --by <decision-id>` | `src/cli/index.ts:71`<br>`src/cli/commands/supersede.ts:6` | **Canonical** | Supersedes an existing decision or candidate |
| `ariadne invalidate` | `<node-id> --by <evidence-id>` | `src/cli/index.ts:67`<br>`src/cli/commands/invalidate.ts:6` | **Canonical** | Re-opens decisions by invalidating foundational evidence |
| `ariadne gate` | `<name> [--format json] [--strict]` | `src/cli/index.ts:73`<br>`src/cli/commands/gate.ts:7` | **Canonical** | Evaluates epistemic quality gates |
| `ariadne verify` | `[--format json]` | `src/cli/index.ts:74` | **Canonical** | Convenience wrapper evaluating `gate all` |
| `ariadne ingest` | `<file> [--type <type>]` | `src/cli/index.ts:81`<br>`src/cli/commands/ingest.ts:53` | **Canonical** | Ingests structured JSON/YAML into graph |
| `ariadne ingest matt` | `<skill> <file>` | `src/cli/commands/ingest.ts:23` | **Accidental** | Dead/unrouted helper export in `ingest.ts` |
| `ariadne ingest gsd` | `<path>` | `src/cli/commands/ingest.ts:47` | **Accidental** | Dead/unrouted helper export in `ingest.ts` |
| `ariadne submit-evidence`| `<artifact-file> [--storage <path>]` | `src/cli/index.ts:82`<br>`src/cli/commands/submit-evidence.ts:12`| **Canonical** | Submits empirical test evidence to graph |
| `ariadne freshness` | `<FRAME-id> [--storage <path>] [--format json] [--assert-clean]` | `src/cli/index.ts:83`<br>`src/cli/commands/freshness.ts:14` | **Canonical** | Verifies evidence source file SHA-256 digests |
| `ariadne coverage` | `<FRAME-id> [--format (json\|markdown)]` | `src/cli/index.ts:84`<br>`src/cli/commands/coverage.ts:10` | **Canonical** | Checks requirement/decision evidence coverage |
| `ariadne briefing` | `<FRAME-id> [--prev-digest <d>] [--storage <path>] [--format (json\|human)]` | `src/cli/index.ts:85`<br>`src/cli/commands/briefing.ts:16` | **Canonical** | Generates prompt-ready briefing context |
| `ariadne delta` | `<from> [<to>] [--root <FRAME-id>] [--node <id>] [--format (text\|json)]` | `src/cli/index.ts:86`<br>`src/cli/commands/delta.ts:13` | **Canonical** | Computes epistemic diff between graph states |
| `ariadne doctor` | `[--format (json\|human)] [--json]` | `src/cli/index.ts:87`<br>`src/cli/commands/doctor.ts:10` | **Canonical** | Diagnostic health check of `.ariadne/` graph |
| `ariadne transition advance`| `<TRANS-id> --to <STATE> --receipt <json>` | `src/cli/index.ts:88`<br>`src/cli/commands/transition.ts:11`| **Canonical** | Advances a zero-downtime transition lifecycle |
| `ariadne report` | `[FRAME-id] [--format (json\|markdown)] [--out <path>]` | `src/cli/index.ts:89`<br>`src/cli/commands/report.ts:12` | **Canonical** | Generates structured markdown/JSON graph report |
| `ariadne narrate` | `[FRAME-id] [--frame <id>] [--format (json\|markdown)] [--out <path>]` | `src/cli/index.ts:90`<br>`src/cli/commands/narrate.ts:14` | **Canonical** | Emits first-person investigation narrative |
| `ariadne narrative` | _(Same as narrate)_ | `src/cli/index.ts:90` | **Legacy Alias**| Shorthand alias for `ariadne narrate` |
| `ariadne viz` | `[--format (dot\|svg\|mermaid\|graphify\|interactive\|graphify-json)] [--out <path>]` | `src/cli/index.ts:92`<br>`src/cli/commands/viz.ts:463` | **Canonical** | Generates visual graph diagrams |
| `ariadne template init` | _None_ | `src/cli/index.ts:95`<br>`src/cli/commands/template.ts:583` | **Canonical** | Emits starter FRAME template |
| `ariadne template apply`| `--type <type>` | `src/cli/index.ts:95`<br>`src/cli/commands/template.ts:588` | **Canonical** | Emits template for given node type |
| `ariadne template list` | _None_ | `src/cli/index.ts:95`<br>`src/cli/commands/template.ts:578` | **Canonical** | Lists supported templates |
| `ariadne template diagnose`| `[--id <id>] [--title <title>] [--statement <st>] [--storage <p>] [--format json]` | `src/cli/commands/template.ts:121` | **Canonical** | Scaffolds differential diagnosis DAG |
| `ariadne template contradict`| `[--id <id>] [--title <title>] [--statement <st>] [--storage <p>] [--format json]` | `src/cli/commands/template.ts:123` | **Canonical** | Scaffolds TRIZ contradiction resolution node |
| `ariadne template transition`| `[--id <id>] [--target <CAN-id>] [--title <t>] [--owner <o>] [--predicate <p>] [--deadline <d>] [--test <test>]` | `src/cli/commands/template.ts:125` | **Canonical** | Scaffolds TRANS zero-downtime evolution node |
| `ariadne template freshness`| `[--output <path>] [--stdout]` | `src/cli/commands/template.ts:127` | **Canonical** | Generates pre-commit freshness check hook script |
| `ariadne merge-driver` | `<ancestor> <current> <other> <result>` | `src/cli/index.ts:96`<br>`src/cli/commands/merge.ts:9` | **Canonical** | Custom Git 3-way merge driver for `.ariadne/GRAPH.jsonl` |
| `ariadne merge-resolve`| `[--auto]` | `src/cli/index.ts:98`<br>`src/cli/commands/merge-resolve.ts:10` | **Canonical** | Interactive/auto conflict resolver |
| `ariadne merge-setup` | `[--hooks]` | `src/cli/index.ts:100`<br>`src/cli/commands/merge-integration.ts:55` | **Canonical** | Configures gitattributes & git config for merge driver |
| `ariadne merge-doctor` | `[--format json]` | `src/cli/index.ts:102`<br>`src/cli/commands/merge-integration.ts:56` | **Canonical** | Verifies git merge driver installation |
| `ariadne merge-check` | `[--format json]` | `src/cli/index.ts:104`<br>`src/cli/commands/merge-check.ts:34` | **Canonical** | Checks git conflict markers in graph journal |
| `ariadne merge-sync` | _None_ | `src/cli/index.ts:106`<br>`src/cli/commands/merge-sync.ts:25` | **Canonical** | Syncs local graph state with remote tracking ref |
| `ariadne migrate` | `[--dry-run] [--rollback <id>]` | `src/cli/index.ts:107`<br>`src/cli/commands/migrate.ts:10` | **Canonical** | Migrates graph journal schemas between versions |
| `ariadne lab` | `<subcommand> [flags]` | `src/cli/index.ts:108`<br>`src/cli/commands/lab.ts:5` | **Legacy Alias**| Bridge forwarding arguments to `runEvolutionLabCli` |
| `ariadne metis status` | `[--format json\|human] [--storage <path>] [--json]` | `src/cli/index.ts:109`<br>`src/cli/commands/metis.ts:44` | **Canonical** | Reports digested skill counts & substrate status |
| `ariadne metis resume-assimilation`| `--submission <path> [--request <p>] [--run-id <id>] [--session-id <id>] [--format json\|human] [--storage <p>]` | `src/cli/index.ts:109`<br>`src/cli/commands/metis.ts:99` | **Canonical** | Submits coordinator WorkSubmission |
| `ariadne metis resume` | _(Same as resume-assimilation)_ | `src/cli/commands/metis.ts:37` | **Legacy Alias**| Shorthand alias |
| `ariadne metis digest` | `<source>` | `src/cli/commands/metis.ts:19` | **Legacy Alias**| Retired writer; throws fast syntax error |
| `ariadne digest` | `<source>` | `src/cli/index.ts:110` | **Legacy Alias**| Top-level retired alias for `ariadne metis digest` |
| `ariadne resume-assimilation`| _(Same as metis resume-assimilation)_ | `src/cli/index.ts:111` | **Legacy Alias**| Top-level shorthand alias |
| `ariadne talos` | `[verify] [--format json\|human] [--storage <path>] [--workflows <path>] [--json]` | `src/cli/index.ts:112`<br>`src/cli/commands/talos.ts:4` | **Canonical** | Runs Talos verification oracle against substrate |

---

### 2.2 `evolution-lab` CLI Surface (`bin/evolution-lab`, entry: `src/evolution-lab/cli/runner.ts`)

| Command / Subcommand | Arguments & Flags | Provenance (File:Line) | Classification | Description / Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `evolution-lab sync` | `--repo <id> [--commit <sha>] [--mirror-only] [--json]` | `src/evolution-lab/cli/runner.ts:162` | **Canonical** | Clones/fetches snapshot of framework repo |
| `evolution-lab discover` | `--repo <id> [--commit <sha>] [--json]` | `src/evolution-lab/cli/runner.ts:175`<br>`src/evolution-lab/cli/discover.ts:130` | **Canonical** | Discovers candidate skills in repo snapshot |
| `evolution-lab prepare` | `--repo <id> [--commit <sha>] [--json]` | `src/evolution-lab/cli/runner.ts:176`<br>`src/evolution-lab/cli/prepare.ts:149` | **Legacy Alias**| Legacy work request proposal only |
| `evolution-lab basis-prepare`| `--repo <id> [--commit <sha>] [--judgments <path>] [--json]` | `src/evolution-lab/cli/runner.ts:180`<br>`src/evolution-lab/cli/basis-audit.ts:252` | **Legacy Alias**| Legacy basis audit request proposal only |
| `evolution-lab core-prepare`| `--base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>] [--judgments <p>] [--json]` | `src/evolution-lab/cli/runner.ts:184`<br>`src/evolution-lab/cli/core-classification.ts:349` | **Legacy Alias**| Legacy shared-core request proposal only |
| `evolution-lab roundtrip-prepare`| `--base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>] [--judgments <p>] [--reconstruction-dir <d>] [--json]` | `src/evolution-lab/cli/runner.ts:188`<br>`src/evolution-lab/cli/roundtrip-judgment.ts:351` | **Legacy Alias**| Legacy round-trip request proposal only |
| `evolution-lab submit` | _Disabled_ | `src/evolution-lab/cli/runner.ts:192` | **Legacy Alias**| Disabled legacy semantic writer (fails with exit code 2) |
| `evolution-lab continue` | _Disabled_ | `src/evolution-lab/cli/runner.ts:192` | **Legacy Alias**| Disabled legacy semantic writer (fails with exit code 2) |
| `evolution-lab basis-submit`| _Disabled_ | `src/evolution-lab/cli/runner.ts:192` | **Legacy Alias**| Disabled legacy semantic writer (fails with exit code 2) |
| `evolution-lab basis-continue`| _Disabled_ | `src/evolution-lab/cli/runner.ts:192` | **Legacy Alias**| Disabled legacy semantic writer (fails with exit code 2) |
| `evolution-lab core-submit`| _Disabled_ | `src/evolution-lab/cli/runner.ts:192` | **Legacy Alias**| Disabled legacy semantic writer (fails with exit code 2) |
| `evolution-lab core-continue`| _Disabled_ | `src/evolution-lab/cli/runner.ts:192` | **Legacy Alias**| Disabled legacy semantic writer (fails with exit code 2) |
| `evolution-lab roundtrip-submit`| _Disabled_ | `src/evolution-lab/cli/runner.ts:192` | **Legacy Alias**| Disabled legacy semantic writer (fails with exit code 2) |
| `evolution-lab roundtrip-continue`| _Disabled_ | `src/evolution-lab/cli/runner.ts:192` | **Legacy Alias**| Disabled legacy semantic writer (fails with exit code 2) |
| `evolution-lab replay` | _Disabled_ | `src/evolution-lab/cli/runner.ts:192` | **Legacy Alias**| Disabled legacy replay (use `compose replay`) |
| `evolution-lab reconstruct-snapshots`| `--base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>] [--out <dir>] [--json]` | `src/evolution-lab/cli/runner.ts:195`<br>`src/evolution-lab/cli/reconstruct-snapshots.ts:331` | **Canonical** | Reconstructs physical skills across pair |
| `evolution-lab analyze` | `--repo <id> [--commit <sha>] [--deterministic-only] [--json]` | `src/evolution-lab/cli/runner.ts:196`<br>`src/evolution-lab/cli/analyze.ts:122` | **Canonical** | Extracts AST components into Canonical IR |
| `evolution-lab validate` | `--ir <path> [--strict] [--json]` | `src/evolution-lab/cli/runner.ts:197`<br>`src/evolution-lab/cli/validate.ts:151` | **Canonical** | Validates Canonical IR against B1-B9 schemas |
| `evolution-lab compare` | `--base <ir_a> --target <ir_b> [--matrix] [--diff] [--json]` | `src/evolution-lab/cli/runner.ts:198`<br>`src/evolution-lab/cli/compare.ts:127` | **Canonical** | Diffs two IR documents across dimensions |
| `evolution-lab reconstruct`| `--ir <path> --target-format <native\|portable-skills> --out <dir> [--behavioral] [--json]` | `src/evolution-lab/cli/runner.ts:199`<br>`src/evolution-lab/cli/reconstruct.ts:134` | **Canonical** | Reconstructs physical files from IR |
| `evolution-lab visualize`| `--ir <path> [--matrix-with <ir_b>] [--mode <html\|tui\|svg\|json>] --out <dir> [--json]` | `src/evolution-lab/cli/runner.ts:200`<br>`src/evolution-lab/cli/visualize.ts:151` | **Canonical** | Emits visual representation of IR |
| `evolution-lab synthesize`| `--recipe <recipe_path> --out <dir> [--json]` | `src/evolution-lab/cli/runner.ts:201`<br>`src/evolution-lab/cli/synthesize.ts:301` | **Canonical** | Synthesizes hybrid IR from multiple sources |
| `evolution-lab eval` | `--harness <path> --benchmark <suite> [--iterations <n>] [--output <path>] [--allow-surrogate] [--json]` | `src/evolution-lab/cli/runner.ts:202`<br>`src/evolution-lab/cli/eval.ts:96` | **Canonical** | Runs benchmark evaluations on IR |
| `evolution-lab daemon` | `--config <config_path> [--poll-interval <sec>] [--once] [--json]` | `src/evolution-lab/cli/runner.ts:226`<br>`src/evolution-lab/cli/daemon.ts:107` | **Canonical** | Continuous upstream polling daemon |
| `evolution-lab assimilate`| `(--repo <id> \| --framework <slug> \| --poll \| --resume <session_id> --submission <path>) [--commit <sha>] [--storage-root <path>] [--json]` | `src/evolution-lab/cli/runner.ts:203`<br>`src/evolution-lab/cli/assimilate.ts:74` | **Canonical** | Assimilation pipeline entry point |

---

### 2.3 Nested `evolution-lab compose` Subcommands (`src/evolution-lab/cli/compose.ts`)

| Action | Flags & Parameters | Line Reference | Classification | Description |
| :--- | :--- | :--- | :--- | :--- |
| `compose start` | `--request <file> --out <analysis-root> [--json]` | `compose.ts:512` | **Canonical** | Starts a multi-stage composition coordinator run |
| `compose status` | `--run <id> [--out <analysis-root>] [--json]` | `compose.ts:557` | **Canonical** | Inspects current stage & obligations of run |
| `compose prepare` | `--run <id> --stage S01\|S02\|S03\|S04\|S07\|S08\|S09 [--out <analysis-root>] [--json]` | `compose.ts:644` | **Canonical** | Prepares stage request payload for external LLM |
| `compose show` | `--request <request-id> [--out <analysis-root>] [--json]` | `compose.ts:683` | **Canonical** | Inspects prepared request contract |
| `compose submit` | `--run <id> --submission <file> [--out <analysis-root>] [--json]` | `compose.ts:722` | **Canonical** | Submits external LLM WorkSubmission for stage |
| `compose continue`| `--run <id> [--assets-manifest <json>] [--out <analysis-root>] [--json]` | `compose.ts:766` | **Canonical** | Advances run state after valid submission |
| `compose compile` | `--run <id> [--assets-manifest <json>] [--out <analysis-root>] [--json]` | `compose.ts:811` | **Canonical** | Compiles shared bundles & source realizations |
| `compose rebase` | `--run <id> --base <generation> --expected-revision <rev> [--request <file>] [--out <analysis-root>] [--json]` | `compose.ts:593` | **Canonical** | Rebases in-flight composition run on newer base |
| `compose seal` | `--input <seal-input.json> [--out <analysis-root>] [--storage-root <trusted-root>] [--json]` | `compose.ts:247` | **Canonical** | Seals candidate generation into immutable closure |
| `compose activate`| `--generation <id> --generation-root <path> --workspace-root <isolated-root> --expected-active <id\|none> [--git-policy <not-required\|required>] [--out <p>] [--storage-root <p>] [--json]` | `compose.ts:288` | **Canonical** | Activates sealed generation in workspace |
| `compose recover` | `--activation <64-hex-id> --workspace-root <isolated-root> [--out <analysis-root>] [--storage-root <trusted-root>] [--json]` | `compose.ts:339` | **Canonical** | Recovers interrupted generation activation |
| `compose rollback`| `--target-generation <id> --workspace-root <isolated-root> --expected-active <id> [--git-policy <not-required\|required>] [--out <p>] [--storage-root <p>] [--json]` | `compose.ts:362` | **Canonical** | Rolls back workspace to prior active generation |
| `compose replay` | `--request <file> --receipts <dir> --out <isolated-root> [--json]` | `compose.ts:399` | **Canonical** | Replays accepted composition closure without LLM calls |
| `compose migrate inventory`| `--legacy-root <path> --out <isolated-root> [--sources <pinned.json>] [--json]` | `compose.ts:463` | **Canonical** | Inventories legacy pre-coordinator substrate state |
| `compose migrate import` | `--legacy-root <path> --out <isolated-root> [--sources <pinned.json>] [--json]` | `compose.ts:479` | **Canonical** | Imports legacy state into coordinator run structure |
| `compose migrate assess` | `--run <shadow-run-id> --out <isolated-root> [--review <json>] [--json]` | `compose.ts:495` | **Canonical** | Assesses migration fidelity and equivalence |
| `compose trial-plan` | `--plan <file> [--json]` | `compose.ts:869` | **Canonical** | Freezes evaluation trial plan |
| `compose submit-receipts` | `--run <id> --plan <file> --executions <file> [--qualitative <file>] [--out <analysis-root>] [--json]` | `compose.ts:897` | **Canonical** | Submits execution & qualitative trial receipts |
| `compose eval-summary` | `--plan <file> --executions <file> [--qualitative <file>] [--json]` | `compose.ts:958` | **Canonical** | Aggregates trial receipts into comparison matrix |
| `compose verify-fidelity` | `--run <id> --realizations <file> --semantic <file> --differential <file> [--json]` | `compose.ts:1004` | **Canonical** | Emits comprehensive fidelity verification report |
| `compose workflow-proposal`| `--proposal <file> [--json]` | `compose.ts:1056` | **Canonical** | Compiles and validates macro-workflow proposal |

---

### 2.4 Nested `evolution-lab nav` Subcommands (`src/evolution-lab/cli/nav.ts`)

| Action | Flags & Parameters | Line Reference | Classification | Description |
| :--- | :--- | :--- | :--- | :--- |
| `nav version` | `[--json]` | `nav.ts:679` | **Canonical** | Reports protocol version, schema, and supported CLI features |
| `nav open` | `(--generation <id> \| --candidate-manifest <path>) --json` | `nav.ts:700` | **Canonical** | Opens active/candidate generation navigation session |
| `nav catalog` | `(--generation <id> \| --candidate-manifest <path>) --json` | `nav.ts:700` | **Canonical** | Emits catalog of available micro-skills & bundles |
| `nav show` | `(--generation <id> \| --candidate-manifest <path>) --skill <id> --json` | `nav.ts:701` | **Canonical** | Displays detailed skill metadata and context pointer contracts |
| `nav recommend`| `(--generation <id> \| --candidate-manifest <path>) --task <json-file> [--authorize-automatic] --json` | `nav.ts:702` | **Canonical** | Recommends relevant skills for task input |
| `nav route` | `(--generation <id> \| --candidate-manifest <path>) --task <json-file> [--authorize-automatic] --json` | `nav.ts:702` | **Canonical** | Computes multi-phase navigation route plan |
| `nav load` | `(--generation <id> \| --candidate-manifest <path>) --bundle <ref> --bindings <json-file> --json` | `nav.ts:703` | **Canonical** | Resolves context pointer bindings for bundle execution |
| `nav next` | `(--generation <id> \| --candidate-manifest <path>) --request <json-file> [--authorize-automatic] --json` | `nav.ts:700` | **Canonical** | Determines next step in active route plan |
| `nav example` | `--candidate-manifest <path> --out <host-owned-dir> --json` | `nav.ts:693` | **Canonical** | Generates host example workspace |
| `nav inventory` | `--workspace-root <dir> --json` | `nav.ts:688` | **Canonical** | Inventories skill slugs in workspace |
| `nav candidate compile`| `--run <id> --analysis-root <dir> --workspace-root <dir> --overlay-id <id> --out <isolated-dir> [--namespace <name>] --json` | `nav.ts:683` | **Canonical** | Compiles candidate navigation overlay |

---

## 3. Domain Entities & Taxonomy (Conceptual Role vs Code Representation)

| Entity / Concept | Conceptual Role (`CONTEXT.md`) | Concrete Representation in `src/` | Classification | Status & Assessment |
| :--- | :--- | :--- | :--- | :--- |
| **Ariadne (Ариадна)** | Epistemic navigation engine; tracks decisions, evidence DAGs, and contradiction resolution. | `src/graph/epistemic-graph.ts` (`EpistemicGraph`), `src/cli/index.ts` (`runCli`), `src/core/` | **Canonical** | Fully aligned. Core identity of the repository and package. |
| **Metis (Метида)** | Canonical knowledge reservoir and substrate; digests external skills into B1-B9 basis, indexed equivalence classes, and runnable mirrors. | `src/evolution-lab/substrate/engine.ts` (`MetisSubstrateEngine`), `src/cli/commands/metis.ts` (`runMetis`), `src/evolution-lab/substrate/schema.ts` | **Internal Engine / Canonical CLI** | Concept matches code implementation (`MetisSubstrateEngine`), but storage is under `.harness-lab/substrate/`, never `.metis/`. |
| **Daedalus (Дедал)** | "Бывший Evolution Lab": Architect & engineer; decomposes multi-skill repos into AST components, anchors modules by intent, maps dependencies. | `src/evolution-lab/reconstruction/context-inferer.ts` (`DaedalusContextInferer`). Decomposition logic lives in `src/evolution-lab/extraction/` without the Daedalus name. | **Internal Engine / Missing** | Conceptual name in `CONTEXT.md` is not used in the extraction/decomposition code; only appears on `DaedalusContextInferer`. |
| **Chimera (Химера)** | Synthesizes disparate skills into coherent hybrid modules with Modal Semantic Cores (`modes: [standard, fast, paranoid]`). | `src/evolution-lab/synthesis/chimera.ts` (`ChimeraSynthesisEngine`, `ChimeraSynthesisOptions`, `ChimeraSynthesisResult`) | **Internal Engine** | Real engine implementation in code. Internal to synthesis layer. |
| **Proteus (Протей)** | Polymorphic projector; compiles canonical IR into discrete micro-skills, state-machine macro-workflows, and platform configuration overlays. | `src/evolution-lab/reconstruction/proteus-dispatcher.ts` (`ProteusCommandDispatcher`), `proteus-schema.ts` (`ProteusProjectionTableSchema`) | **Internal Engine** | Fully implemented in code. Dispatches commands to internal Metis atomic micro-skills. |
| **Talos (Талос)** | Bronze automaton guard; runs autonomous verification suites (B9) and architecture test oracles (`npm run test:arch`). | `src/evolution-lab/talos/engine.ts` (`TalosVerificationHarness`), `barrier.ts` (`TalosBarrierVerification`), `policy.ts`, `src/cli/commands/talos.ts` | **Canonical CLI & Engine** | User-facing command (`ariadne talos`) and internal verification harness. Fully implemented. |
| **Moirai (Мойры)** | Adaptive pipeline synthesis and pruning mechanism; weaves and re-spins the canonical optimal workflow ("Ariadne's Thread"). | `src/evolution-lab/reconstruction/moirai-engine.ts` (`MoiraiThreadingEngine`), `moirai-schema.ts` (`MasterThreadManifestSchema`, `MoiraiObjectiveFunctionSchema`) | **Internal Engine** | Fully implemented engine in code; evaluates hysteresis and weaves `master-thread.json`. |
| **Ariadne's Thread / Master Thread** | Canonical, self-optimizing master workflow derived deterministically by evaluating competing workflow steps against evidence. | `src/evolution-lab/reconstruction/moirai-schema.ts` (`master-thread.json`), `src/evolution-lab/navigation/projection.ts` (`master-path.json`) | **Canonical Artifact** | Stored canonically at `.harness-lab/substrate/thread/master-thread.json` (and projected to `.harness-lab/navigation/master-path.json`). |
| **Golden Path** | Synonym for Ariadne's Thread in documentation. | Referenced in comments and `golden_path_score` fields in `src/evolution-lab/reconstruction/moirai-schema.ts:187`. | **Legacy Alias / Conceptual** | Conceptual synonym. Master Thread is the technical record. |

---

## 4. Storage Roots & State Paths

| Path / Pattern | Storage Layer | Declared In | Concrete Content & Manifests | Classification | Assessment |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `.ariadne/` | Epistemic Graph | `src/graph/storage.ts`<br>`src/cli/workspace.ts` | `GRAPH.jsonl` (event log), `cards/` (decision/diagnostic cards), `backups/`, `staging/`, `.lock/` | **Canonical** | The true primary project storage root for Ariadne reasoning. |
| `.harness-lab/` | Evolution Lab / Metis Substrate | `src/evolution-lab/ingestion/storage.ts:3` | `registry.json`, `snapshots/`, `evidence/`, `core-classification/`, `reconstructions/`, `roundtrip-judgments/`, `substrate/`, `composition/`, `daemon/`, `navigation/` | **Accidental / Legacy** | Hardcoded as `DEFAULT_HARNESS_LAB_DIR`. Retains historical `harness-lab` name instead of `ariadne` or `metis`. |
| `.harness-lab/substrate/` | Metis Substrate | `src/evolution-lab/ingestion/storage.ts:124` | `index.json`, `skills/<slug>/`, `projections/commands.json`, `thread/master-thread.json`, `provenance.json` | **Internal Engine** | Real storage location of the Metis substrate. |
| `.harness-lab/composition/` | Coordinator Store | `src/evolution-lab/composition/store.ts` | `ariadne.composition.json`, `status.json`, stage directories `S00`–`S09`, trial plans, receipts | **Canonical** | Primary transactional working store for composition runs. |
| `.harness-lab/navigation/` | Navigation Projection | `src/evolution-lab/navigation/projection.ts` | `generation-manifest.json`, `master-path.json`, `skill-catalog.json`, `navigation-generation.lock.json` | **Canonical** | Derived runtime projections for host agent navigation. |
| `.harness-lab/daemon/` | Daemon Ledger | `src/evolution-lab/daemon/schemas.ts` | `audit-ledger.jsonl`, `daemon.lock`, `snapshot-index.json` | **Internal Engine** | Daemon polling and change audit state. |
| `.agents/` | Host Runtime & Skills | `src/evolution-lab/composition/generation-activation.ts` | `.agents/skills/`, `.agents/generations/<gen_id>/`, `.agents/active` | **Canonical** | Standard ecosystem path for agent skills and sealed generations. |
| `.agents/generations/<id>/` | Sealed Generations | `CONTEXT.md:20`<br>`ADR-0034` | Sealed immutable generation bundles, realizations, `manifest.json`, `approval.json` | **Canonical** | Production target for activated skill generations. |
| `.agents/worktrees/talos-eval-*` | Worktree Evaluation | `CONTEXT.md:102` | Temporary isolated git worktree for shadow benchmark execution | **Internal Engine** | Ephemeral worktree paths. |
| `.metis/` | Mythological Substrate | `CONTEXT.md` (implied) | _None (Never created)_ | **Missing** | Conceptual only; substrate is physically placed inside `.harness-lab/substrate/`. |

---

## 5. Packaged Skills & Documentation Titles

### 5.1 Skills Inventory (`.agents/skills/`)

| Skill Directory | Frontmatter `name` | Packaged in `package.json` `files` | Frontmatter Description Summary | Classification |
| :--- | :--- | :--- | :--- | :--- |
| `ariadne` | `ariadne` | **Yes** (`package.json:21`) | Core skill: record unknowns, claims, assumptions, contradictions, decision cards. | **Canonical** |
| `ariadne-prime` | `ariadne-prime` | **Yes** (`package.json:22`) | Manually activates Ariadne's epistemic contract for the current task (`/ariadne-prime`). | **Canonical** |
| `ariadne-uncertainty` | `ariadne-uncertainty`| **Yes** (`package.json:23`) | Frame uncertainty in one sentence, log unknowns, route to resolving skill. | **Canonical** |
| `ariadne-frame` | `ariadne-frame` | **Yes** (`package.json:24`) | Strip premature nouns, write observable pre/postconditions. | **Canonical** |
| `ariadne-diagnose` | `ariadne-diagnose` | **Yes** (`package.json:25`) | Debug bugs, failing tests, perf drops via causal hypothesis DAG & reproduction. | **Canonical** |
| `ariadne-transform` | `ariadne-transform` | **Yes** (`package.json:26`) | Refactor/simplify components without changing behavior. | **Canonical** |
| `ariadne-explore` | `ariadne-explore` | **Yes** (`package.json:27`) | Generate structurally different design options (vary ownership, state, timing). | **Canonical** |
| `ariadne-knowledge` | `ariadne-knowledge` | **Yes** (`package.json:28`) | Resolve unknowns with cheapest discriminating fact (code inspection, docs, spike). | **Canonical** |
| `ariadne-dependencies`| `ariadne-dependencies`| **Yes** (`package.json:29`) | Map blast radius before changing core components or APIs. | **Canonical** |
| `ariadne-dynamics` | `ariadne-dynamics` | **Yes** (`package.json:30`) | Model system under load/time: queues, backpressure, retries, tail latency. | **Canonical** |
| `ariadne-value` | `ariadne-value` | **Yes** (`package.json:31`) | Multi-candidate selection filtering on hard constraints and change radius. | **Canonical** |
| `ariadne-validate` | `ariadne-validate` | **Yes** (`package.json:32`) | Prove design claims with tests at proper level; plan safe rollouts. | **Canonical** |
| `ariadne-user-challenge`| `ariadne-user-challenge`| **Yes** (`package.json:33`) | Push back when user premise conflicts with evidence or hard constraints. | **Canonical** |
| `ariadne-narrative` | `ariadne-narrative` | **Yes** (`package.json:34`) | Turn decision graph into first-person investigation narrative. | **Canonical** |
| `evolution-lab` | `evolution-lab` | **Yes** (`package.json:35`) | Decompose frameworks into B1-B9 components, extract lossless remainder, verify. | **Canonical** |
| `ariadne-integrate` | `ariadne-integrate` | **No** | Meta-skill for inspecting skills & generating companion integration skills. | **Accidental** |
| `product-graph` | `product-graph` | **No** | Synthesize Ariadne graph from product context bundle (`extract-product-context`). | **Internal Engine** |
| `parallel-worktree-executor`| `parallel-worktree-executor`| **No** | Orchestrates subagents across isolated worktrees. | **Internal Engine** |
| `methodize` | `methodize` | **No** | Legacy teaching skill router. | **Legacy Alias** |
| `methodize-ariadne` | `methodize-ariadne` | **No** | Legacy Ariadne teaching skill. | **Legacy Alias** |

---

### 5.2 Documentation Titles and Headings

| Document Path | Document Title (`#`) | Key Headings (`##`) | Classification |
| :--- | :--- | :--- | :--- |
| `README.md` | `# ariadne-reasoning` | Product boundary, Install, Canonical Use Cases, Usage (CLI, Evolution Lab CLI, Library), Documentation | **Canonical** |
| `CONTEXT.md` | `# Ariadne & Mythological Substrate Domain Context` | Greek Mythological Taxonomy & Architecture, Epistemic Skill Digestion Substrate, Semantic Unit Disambiguation, Modal Semantic Core, Ariadne's Thread, Kahn DAG Gate | **Canonical** |
| `AGENTS.md` | _None (Starts with `## Agent skills`)_ | Agent skills, Documentation language, Issue tracker, Triage labels, Domain docs, Git on the /mnt/c working tree, Verification | **Canonical** |
| `docs/evolution-lab-cli.md` | `# Evolution Lab CLI` | Build and install, Registry and storage, Extraction scope, Command workflow, Composition sealing, Generation activation | **Canonical** |
| `docs/use-cases.md` | `# Canonical Use Cases & Ergonomic Reference` | Profile D: Dual Focus, UC-01 Intermittent Concurrency Flakes, UC-02 Separation Principles, UC-03 Zero-Downtime State Evolution, UC-04 Freshness & Invalidation, UC-05 Epistemic Quality Gate | **Canonical** |
| `docs/spec.md` | `# Ariadne Functional Specification` | Mission & Boundary, Canonical Graph Schema, Invariant Gates, CLI Contract, Storage Engine | **Canonical** |
| `docs/TICKETS.md` | `# Ariadne Roadmap & Implementation Tickets` | Phase 1 Foundation, Phase 2 Invalidation Engine, Phase 3 Ecosystem & Verification | **Canonical** |
| `docs/adr/0001`–`0034` | `# ADR-XXXX: <Title>` | Complete architectural decision record sequence (0001 Hybrid Architecture through 0034 Shared Core Skill Synthesis) | **Canonical** |
