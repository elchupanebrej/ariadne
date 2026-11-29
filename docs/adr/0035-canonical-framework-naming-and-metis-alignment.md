# Canonical Framework Naming, Metis Subsystem Alignment, and Drift Prevention

**Status: accepted.**

**Date: 2026-11-09**

**Authority:** Adopted under Wayfinder ticket `07-canonical-naming-spec-and-adr.md` and approved by user directive on 2026-11-09, locking the findings of `.scratch/framework-naming-audit/spec.md` into normative architectural policy.

---

## Context

The repository historically accumulated naming layers from sequential development phases: the initial `harness-lab` incubator, the standalone `evolution-lab` skill synthesis engine, and the overarching `ariadne-reasoning` epistemic framework.

Mechanical audit (`.scratch/framework-naming-audit/findings.md`, DIV-01 through DIV-10) revealed severe structural fragmentation:
1. `package.json` published two binaries (`ariadne` and `evolution-lab`) with skewed version strings (0.2.0 vs 1.0.0).
2. Documentation and CLI actively deprecated `metis digest` in favor of `evolution-lab compose`, contradicting the domain hierarchy where Metis is the canonical knowledge substrate.
3. Key workflows in `CONTEXT.md` cited nonexistent scripts (`npm run assimilate`).
4. Default storage paths were hardcoded to `.harness-lab/` across 19 files, while `.metis/` did not exist on disk.
5. Greek mythical entities were haphazardly mixed across CLI subcommands, internal engines, and documentation.
6. 13 disabled or proposal command stubs cluttered the CLI runner.

Because the package has no external third-party consumers, backwards compatibility is explicitly waived to achieve a clean, coherent architecture.

---

## Relationship to Prior Decisions

| Prior Decision | Relationship and Scope |
| :--- | :--- |
| [ADR-0017](0017-epistemic-graph-as-sole-public-interface.md) | **Satisfied, unchanged.** All epistemic graph interactions continue exclusively through `EpistemicGraph`. Metis composition, navigation, and CAS artifacts are substrate models; no secondary graph driver is introduced. |
| [ADR-0018](0018-epistemic-focus-and-host-owned-operations.md) | **Satisfied, unchanged.** Metis remains an analysis and synthesis engine. Host agents retain ownership of model dispatch, task state, workflow loops, and permissions. |
| [ADR-0033](0033-epistemic-skill-digestion-and-synthesis-substrate.md) | **Amended in command surface and storage.** The digestion substrate and Canonical IR retain their schemas, but operational CLI invocations move from `evolution-lab` to `ariadne metis`, and storage consolidates from `.harness-lab/` to `.ariadne/metis/`. |
| [ADR-0034](0034-shared-core-skill-synthesis-and-activation.md) | **Amended in command surface and storage.** The composition coordinator and single-pointer activation lifecycle are preserved exactly as designed, but are invoked canonically via `ariadne metis compose <action>`. |
| [ADR-0036](0036-conflict-judgment-boundary-and-synthesis-retirement.md) | **Amended in clause 3.** `ariadne metis synthesize` is removed from the canonical hierarchy; synthesis runs through `ariadne metis compose`. |

---

## Normative Decision Clauses

### 1. The Two-Tier Demarcation Principle
> **"Mythology is for skills, operational level is for CLI."**

- **CLI Operational Level:** Terminal commands are strictly deterministic verbs and nouns (`compose`, `nav`, `status`, `assimilate`, `sync`, `analyze`, `validate`, `verify`). No mythological deities appear as CLI subcommands (no `daedalus`, `chimera`, `moirai` in the terminal).
- **Skill Cognitive Level:** The Greek mythological taxonomy (Ariadne, Metis, Daedalus, Chimera, Proteus, Talos, Moirai) is dedicated to agent skills, role prompting, and conceptual domain architecture in `CONTEXT.md`.
- **Internal Engine Names:** Internal classes implement these roles and retain matching names (`ChimeraSynthesisEngine`, `ProteusCommandDispatcher`, `MoiraiThreadingEngine`, `TalosVerificationHarness`, `DaedalusContextInferer`).

### 2. Single Published Binary
- `ariadne` (`dist/cli/index.js`) is the sole binary published by `ariadne-reasoning` in `package.json:bin`.
- `bin.evolution-lab` is removed from `package.json:bin`.
- The `ariadne lab` pass-through bridge is deleted from `src/cli/index.ts`.
- The 13 disabled/proposal command stubs in `runner.ts` (`submit`, `continue`, `basis-*`, `core-*`, `roundtrip-*`, `prepare`) are deleted.

### 3. Unified Subcommand Hierarchy (`ariadne metis <action>`)
All skill digestion, synthesis, composition coordinator, and navigation operations reside under `ariadne metis`:
- `ariadne metis compose (start|prepare|submit|continue|compile|seal|activate|recover|rollback|replay)`
- `ariadne metis nav (catalog|route|recommend|load|show|open|version|inventory)`
- `ariadne metis status`
- `ariadne metis resume-assimilation`
- `ariadne metis sync|analyze|validate|compare|reconstruct|visualize|synthesize|eval|daemon`
- `ariadne metis verify`

### 4. Single Unified Storage Root (`.ariadne/metis/`)
- The repository root exposes strictly one hidden framework folder: `.ariadne/`.
- All substrate, CAS snapshots, composition runs, and navigation projections are stored under `.ariadne/metis/`.
- `DEFAULT_HARNESS_LAB_DIR` is replaced by `DEFAULT_METIS_STORAGE_DIR = ".ariadne/metis"`.
- `.ariadne/metis/` is gitignored; `.ariadne/GRAPH.jsonl` remains tracked.

### 5. Source Module Alignment
- `src/evolution-lab/` is migrated to `src/metis/`.

### 6. Elimination of Ghost Scripts
- `package.json:scripts` registers `"assimilate": "node dist/cli/index.js metis resume-assimilation"`.

### 7. Automated Architectural Invariant (`test:arch`)
- `tests/architecture/framework-naming-invariants.test.ts` is added to `npm run test:arch`, enforcing:
  1. `package.json:bin` contains strictly `['ariadne']`.
  2. Every `npm run <cmd>` referenced in `CONTEXT.md`, `README.md`, or `docs/` exists in `package.json:scripts`.
  3. Every documented `ariadne metis <cmd>` exists in CLI dispatchers.
  4. Zero occurrences of `evolution-lab` as an operational command in canonical documentation.
  5. Zero occurrences of `".harness-lab"` in active `src/` code.
