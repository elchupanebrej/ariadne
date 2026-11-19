# Ariadne Framework Naming Inconsistency & Divergence Report

**Date:** 2026-11-09  
**Source:** Audit of code, AST declarations, CLI parsers, documentation, and user constraints.  
**Related Ticket:** [02-divergence-and-inconsistency-audit.md](issues/02-divergence-and-inconsistency-audit.md)  
**Evidence Base:** [naming-inventory.md](naming-inventory.md)

---

## 1. Summary of Critical Divergences

| ID | Category | Severity | Divergence Summary | Code Provenance | Doc Provenance |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **DIV-01** | Public Tool Framing | **Blocking** | `evolution-lab` remains primary public framing across binary, docs, and skills despite explicit user mandate that `metis` is canonical and `evolution-lab` is deprecated. | `package.json:16`<br>`src/evolution-lab/cli/runner.ts:32` | `README.md:123`<br>`docs/evolution-lab-cli.md:1` |
| **DIV-02** | Command Surface Contradiction | **High** | Docs and CLI claim `metis digest` is retired in favor of `evolution-lab compose`, actively deprecating `metis` while user constraint requires `metis` as canonical. | `src/cli/commands/metis.ts:20` | `docs/evolution-lab-cli.md:156` |
| **DIV-03** | Ghost Script | **Medium** | `npm run assimilate` is documented in `CONTEXT.md` for coordinator resumption, but does not exist in `package.json`. | _Missing in package.json_ | `CONTEXT.md:126` |
| **DIV-04** | Storage Root Disconnect | **High** | Default storage root is hardcoded to `.harness-lab/` across 19 files. `.metis/` does not exist on disk. `CONTEXT.md` cites nonexistent paths like `.harness-lab/substrate/` and `.agents/generations/`. | `src/evolution-lab/ingestion/storage.ts:3` (`DEFAULT_HARNESS_LAB_DIR`) | `CONTEXT.md:14-25, 57-73` |
| **DIV-05** | Dual CLI Dispatch Surfaces | **Medium** | Redundant dispatch layers: `ariadne lab <cmd>` passes through to `runEvolutionLabCli`, while `ariadne metis` has separate implementation with distinct subcommands (`status`, `resume-assimilation`). | `src/cli/commands/lab.ts:5`<br>`src/cli/commands/metis.ts:44` | `README.md:123` |
| **DIV-06** | Domain Entity Mismatch (Daedalus) | **Medium** | `CONTEXT.md` defines Daedalus as the AST decomposition engine, but in code decomposition is `DecompositionEngine` (`src/evolution-lab/extraction/`). Daedalus only names `DaedalusContextInferer`. | `src/evolution-lab/reconstruction/context-inferer.ts:40`<br>`src/evolution-lab/extraction/engine.ts:1` | `CONTEXT.md:10` |
| **DIV-07** | Version Skew | **Low** | `ariadne --version` reports `0.2.0`, while `evolution-lab --help` reports `1.0.0`. | `src/cli/contract.ts:7`<br>`src/evolution-lab/cli/runner.ts:32` | `package.json:3` |
| **DIV-08** | Dead / Disabled Legacy CLI Stubs | **Medium** | `evolution-lab` exposes 9 disabled commands (`submit`, `continue`, `basis-submit`, etc.) that exit with code 2, and 4 legacy "proposal-only" commands (`prepare`, `core-prepare`, etc.). | `src/evolution-lab/cli/runner.ts:176-194` | `docs/evolution-lab-cli.md` |
| **DIV-09** | Unrouted CLI Subcommands | **Low** | `ariadne ingest` implements and exports `runMattIngest` and `runGsdIngest`, but CLI dispatcher routes all arguments to `runIngest` as file paths. | `src/cli/commands/ingest.ts:23, 47`<br>`src/cli/index.ts:81` | None |
| **DIV-10** | Skills Packaging Drift | **Low** | `evolution-lab` skill is published in `package.json:files`, but internal skills (`product-graph`, `parallel-worktree-executor`, `ariadne-integrate`) are not published. | `package.json:21-35` | `.agents/skills/` |

---

## 2. Inconsistency Analysis (7 Core Evaluation Questions)

### Q1: Is the name used consistently in code, docs, and requirements?
- **NO.**
  - **Product / Engine Name:** Requirements state `metis` is the canonical public name. Docs (`README.md`, `docs/evolution-lab-cli.md`) use `evolution-lab`. Code divides between `evolution-lab` (bin/directory) and `metis` (CLI subcommand / engine class).
  - **Storage Root:** Code uses `.harness-lab` exclusively (`src/evolution-lab/ingestion/storage.ts:3`). Docs describe Metis substrate concepts. Users expect alignment with tool identity (`.metis` or `.ariadne`).
  - **Master Workflow:** Alternates between "Ariadne's Thread" (`CONTEXT.md:11`), "Golden Path" (`CONTEXT.md:17`, `moirai-schema.ts:187`), and "Master Thread" (`master-thread.json`, `master-path.json`).

### Q2: Does the name describe the behavior, or a historical accident?
- **Historical Accidents:**
  - `.harness-lab/`: Remnant of the earlier `harness-lab` project name prior to Ariadne rebranding.
  - `evolution-lab`: Remnant of the standalone Evolution Lab research tool before convergence into Ariadne.
  - `legacySemanticWriterDisabled`: 9 CLI commands retained purely to fail with an explanatory error instead of being removed or placed behind an explicit migration namespace.
  - `ariadne lab`: Shorthand bridge introduced as a temporary forwarding wrapper.

### Q3: Is the same concept named differently in different layers?
- **YES.**
  - **Resumption of Assimilation:**
    - Documented in `CONTEXT.md:126` as `npm run assimilate --resume <id> --submission <file>`.
    - Implemented in `src/evolution-lab/cli/runner.ts:203` as `evolution-lab assimilate --resume <id> --submission <file>`.
    - Implemented in `src/cli/commands/metis.ts:37` as `ariadne metis resume-assimilation --submission <file> --session-id <id>` (alias: `ariadne metis resume`).
    - Implemented in `src/cli/index.ts:111` as top-level `ariadne resume-assimilation`.
  - **Substrate Storage:**
    - Documented conceptually as "Metis Substrate" (`CONTEXT.md:14`).
    - Implemented in storage as `.harness-lab/substrate/` (`src/evolution-lab/ingestion/storage.ts:124`).
  - **AST Decomposition:**
    - Documented as "Daedalus" (`CONTEXT.md:10`).
    - Implemented as `DecompositionEngine` (`src/evolution-lab/extraction/engine.ts`).

### Q4: Is the same name used for different concepts?
- **YES.**
  - **`prepare` / `submit` / `continue`:**
    - Exists at top level in `evolution-lab prepare|submit|continue` as disabled legacy semantic commands.
    - Exists under `evolution-lab compose prepare|submit|continue` as the active coordinator protocol.
  - **`replay`:**
    - Exists at top level in `evolution-lab replay` (disabled).
    - Exists under `evolution-lab compose replay` (active).
  - **`Daedalus`:**
    - Documented as the framework AST decomposition system.
    - Implemented in code strictly as `DaedalusContextInferer` (inferring git/workspace pointer contexts for Proteus reconstruction).

### Q5: Is there a legacy alias without a deprecation path?
- **YES.**
  - `ariadne lab`: Forwards blindly without emitting deprecation notices on stderr.
  - `ariadne narrative`: Alias for `ariadne narrate` without deprecation warning.
  - `evolution-lab`: Full binary has no deprecation notice pointing users toward `metis` or `ariadne`.
  - `ariadne metis digest` & `ariadne digest`: Hardcoded fatal syntax errors that tell users to use `evolution-lab compose` (the opposite of the canonical direction!).

### Q6: Does a documented command/script/path actually exist?
- **DIVERGENT (Nonexistent Items):**
  - `npm run assimilate` (`CONTEXT.md:126`): **Does NOT exist** in `package.json`.
  - `.metis/`: **Does NOT exist** anywhere on disk.
  - `ariadne ingest matt` (`src/cli/commands/ingest.ts:23`): Documented in usage string inside function, but unrouted by CLI.
  - `ariadne ingest gsd` (`src/cli/commands/ingest.ts:47`): Documented in usage string inside function, but unrouted by CLI.

### Q7: Does an implemented public command lack documentation?
- **YES.**
  - `ariadne talos verify` (`src/cli/commands/talos.ts:4`): Implemented and functional, but missing from `docs/evolution-lab-cli.md` and `README.md`.
  - `evolution-lab compose trial-plan`, `compose submit-receipts`, `compose eval-summary`, `compose verify-fidelity`, `compose workflow-proposal`: Implemented in `src/evolution-lab/cli/compose.ts`, but omitted or incompletely specified in public documentation guides.
  - `evolution-lab nav candidate compile` (`src/evolution-lab/cli/nav.ts:683`): Implemented but undocumented in `README.md`.

---

## 3. Detailed Divergence Records with File:Line Provenance

### DIV-01: `evolution-lab` as Primary Public Surface
- **Evidence:**
  - `package.json:16`: `"bin": { "ariadne": "dist/cli/index.js", "evolution-lab": "bin/evolution-lab" }`
  - `README.md:19, 123-125`: Refers readers to `evolution-lab` CLI and `./docs/evolution-lab-cli.md`.
  - `docs/evolution-lab-cli.md:1`: Title is `# Evolution Lab CLI`.
  - `.agents/skills/evolution-lab/SKILL.md:2`: Skill named `evolution-lab`.
- **Conflict:** Violates user constraint: *"Мы договаривались, что будет использоваться имя metis, а evolution-lab — не будет."*

### DIV-02: `metis digest` Retirement Contradiction
- **Evidence:**
  - `src/cli/commands/metis.ts:20-25`:
    ```ts
    if (args[0] === "digest") {
      throw syntaxError(
        "The legacy 'metis digest' writer is retired because it writes semantic artifacts outside the composition coordinator. Use 'evolution-lab compose start'...",
        "Use the evolution-lab compose coordinator for accepted work.",
      );
    }
    ```
  - `docs/evolution-lab-cli.md:156`:
    *"The `ariadne metis digest` command and its `ariadne digest` alias are retired... Use `evolution-lab compose start`... `ariadne metis status` remains a read-only inventory command."*
- **Conflict:** Retires the name `metis` while actively steering users to `evolution-lab compose`. If Metis is the canonical tool, the composition coordinator belongs under `metis` (e.g. `metis compose` or `ariadne metis compose`), not `evolution-lab`.

### DIV-03: Missing `npm run assimilate` Script
- **Evidence:**
  - `CONTEXT.md:126`:
    *"The deterministic CLI interface (`npm run assimilate --resume <session-id> --submission <judgment.json>`) allowing external LLM judges under ADR-0031 to submit structured semantic relation verdicts..."*
  - `package.json:61-80`: No script named `assimilate`.
- **Conflict:** A developer following `CONTEXT.md` gets `npm ERR! Missing script: "assimilate"`.

### DIV-04: Storage Root `.harness-lab` Hardcoding
- **Evidence:**
  - `src/evolution-lab/ingestion/storage.ts:3`: `export const DEFAULT_HARNESS_LAB_DIR = ".harness-lab" as const;`
  - Used in 19 files across `src/evolution-lab/cli/` and `src/evolution-lab/substrate/engine.ts:108`.
  - `CONTEXT.md:14-25`: Mentions Metis knowledge substrate, but substrate physically lives at `.harness-lab/substrate/`.
- **Conflict:** Storage naming reflects an abandoned brand (`harness-lab`).

### DIV-05: Redundant CLI Bridges
- **Evidence:**
  - `src/cli/index.ts:108`: `if (command === "lab") return await runLab(args.slice(1), io);`
  - `src/cli/index.ts:109`: `if (command === "metis") return await runMetis(args.slice(1), io);`
  - `src/cli/index.ts:111`: `if (command === "resume-assimilation") return await runMetis(["resume-assimilation", ...args.slice(1)], io);`
  - `src/cli/commands/lab.ts:5-10`: Forwards all arguments to `runEvolutionLabCli`.
- **Conflict:** Users face a confusing decision matrix: do they run `evolution-lab compose`, `ariadne lab compose`, `ariadne metis resume-assimilation`, or `ariadne resume-assimilation`?

### DIV-06: Greek Entity Domain Gap: Daedalus
- **Evidence:**
  - `CONTEXT.md:10`:
    *"🔨 Daedalus (Дедал — Бывший Evolution Lab): The architect and engineer. Decomposes multi-skill repositories into AST components..."*
  - `src/evolution-lab/extraction/engine.ts`: Named `DecompositionEngine`.
  - `src/evolution-lab/extraction/ast-parser.ts`: Named `UnifiedAstParser`.
  - `src/evolution-lab/reconstruction/context-inferer.ts:40`: `export class DaedalusContextInferer`.
- **Conflict:** Daedalus is documented as the decomposition/AST engine, but code implements it as a context inferer for git pointers.

### DIV-07: Version Skew Between Entry Points
- **Evidence:**
  - `src/cli/contract.ts:7`: `export const CLI_VERSION = "0.2.0";`
  - `src/evolution-lab/cli/runner.ts:32`: `name: "evolution-lab", version: "1.0.0"`
  - `package.json:3`: `"version": "0.2.0"`
- **Conflict:** Running `ariadne --version` returns 0.2.0, but `evolution-lab --help` prints version 1.0.0.

### DIV-08: 13 Dead/Disabled Legacy Commands in `evolution-lab`
- **Evidence:**
  - `src/evolution-lab/cli/runner.ts:176-194`:
    - Proposals: `prepare`, `basis-prepare`, `core-prepare`, `roundtrip-prepare`.
    - Disabled stubs: `submit`, `continue`, `basis-submit`, `basis-continue`, `core-submit`, `core-continue`, `roundtrip-submit`, `roundtrip-continue`, `replay`.
- **Conflict:** Clutters CLI help and runner dispatch with dead historical artifacts.

### DIV-09: Unrouted Helpers in `ariadne ingest`
- **Evidence:**
  - `src/cli/commands/ingest.ts:23`: `export async function runMattIngest` ("Usage: ariadne ingest matt <skill> <file>")
  - `src/cli/commands/ingest.ts:47`: `export async function runGsdIngest` ("Usage: ariadne ingest gsd <path>")
  - `src/cli/index.ts:81`: `if (command === "ingest") return await runIngest(args.slice(1), io);`
- **Conflict:** `runIngest` does not check for subcommands `matt` or `gsd`, treating them as file names and throwing `ENOENT`.

---

## 4. Input for Downstream Decision Tickets

These findings directly unblock the upcoming grilling decisions:
1. **Ticket 03 (Binary & CLI Entry Points):** Must resolve whether `metis` is a standalone binary (`bin/metis`), an `ariadne metis` subcommand, or both, and implement the deprecation wrapper for `evolution-lab` and `ariadne lab`.
2. **Ticket 04 (Domain Taxonomy):** Must resolve whether Daedalus, Chimera, Proteus, Talos, Moirai belong in the public CLI or remain internal engine implementation names, and align `CONTEXT.md` with code.
3. **Ticket 05 (Storage Root):** Must decide whether to migrate `DEFAULT_HARNESS_LAB_DIR = ".harness-lab"` to `.metis` with an automatic migration/symlink fallback.
4. **Ticket 06 (Deprecation & Drift Invariant):** Must define the deprecation timeline for `evolution-lab` and write the architecture test guarding against missing scripts/commands like `npm run assimilate`.
