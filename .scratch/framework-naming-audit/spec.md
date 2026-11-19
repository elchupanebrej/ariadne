# Canonical Framework Naming Specification: Ariadne & Metis

**Status:** Approved  
**Date:** 2026-11-09  
**Decision Record:** [ADR-0035](../../docs/adr/0035-canonical-framework-naming-and-metis-alignment.md)  
**Effort Directory:** `.scratch/framework-naming-audit/`  
**Preceding Deliverables:** [naming-inventory.md](naming-inventory.md), [findings.md](findings.md), [map.md](map.md)

---

## 1. Context and Problem Statement

The Ariadne framework historically evolved through multiple stages (`harness-lab`, `evolution-lab`, `ariadne-reasoning`). This produced severe architectural and ergonomic inconsistencies (documented in `findings.md` as DIV-01 through DIV-10):
1. **Public Tool Skew:** `evolution-lab` remained a primary published binary and documentation title despite user mandate establishing `metis` as canonical.
2. **Contradictory Commands:** Documentation and CLI actively deprecated `metis digest` in favor of `evolution-lab compose`, inverting the domain hierarchy.
3. **Ghost Scripts:** Key workflows in `CONTEXT.md` (e.g. `npm run assimilate`) referenced scripts absent in `package.json`.
4. **Storage Proliferation:** Code hardcoded `.harness-lab/` across 19 files, while `.metis/` did not exist on disk.
5. **Taxonomy Confusion:** Greek mythological terms (Daedalus, Chimera, Proteus, Moirai) were conflated with CLI commands and internal engines.
6. **Dead Code:** 13 disabled/proposal command stubs lingered in the CLI runner.

Because this framework has no external third-party consumers, backwards compatibility is waived. A clean, single-identity architecture is established immediately.

---

## 2. Core Architectural Principles

### 2.1 The Two-Tier Demarcation Principle
> **"Mythology is for skills, operational level is for CLI."**

- **Operational Level (CLI):** All terminal commands are strictly functional, deterministic verbs and nouns (`compose`, `nav`, `status`, `assimilate`, `sync`, `analyze`, `validate`). No mythological deities appear as CLI subcommands (no `daedalus`, `chimera`, `moirai` in the terminal).
- **Mythological Level (Skills & Cognitive Personas):** The Greek pantheon (Ariadne, Metis, Daedalus, Chimera, Proteus, Talos, Moirai) belongs exclusively to agent skills (`.agents/skills/`), prompt roles, and conceptual domain documentation (`CONTEXT.md`).
- **Internal Engine Names:** Implementation classes retain mythological names matching their conceptual role (`ChimeraSynthesisEngine`, `ProteusCommandDispatcher`, `MoiraiThreadingEngine`, `TalosVerificationHarness`, `DaedalusContextInferer`).

### 2.2 Single Unified Framework Root
> **"One binary in PATH, one hidden directory in repo."**

- **Single Binary:** `ariadne` (`package.json:bin`) is the sole binary published by `ariadne-reasoning`.
- **Single Storage Root:** `.ariadne/` is the sole hidden directory at repo root:
  - `.ariadne/GRAPH.jsonl`, `.ariadne/cards/` — Epistemic Graph.
  - `.ariadne/metis/` — Metis substrate, CAS snapshots, composition coordinator runs, and navigation projections.
  - Complete elimination of `.harness-lab/` and separate top-level `.metis/` folders.

---

## 3. Canonical Architecture Specification

### 3.1 Binary and NPM Manifest (`package.json`)

```json
{
  "name": "ariadne-reasoning",
  "version": "0.2.0",
  "bin": {
    "ariadne": "dist/cli/index.js"
  },
  "scripts": {
    "assimilate": "node dist/cli/index.js metis resume-assimilation"
  }
}
```
- `bin.evolution-lab` is completely removed.
- `npm run assimilate` is formally registered in `package.json:scripts` to resolve DIV-03.

### 3.2 CLI Command Hierarchy

The `ariadne` CLI organizes commands into two primary branches:

#### Branch A: Epistemic Graph & Governance (`ariadne <command>`)
- `ariadne init [--root <path>]`
- `ariadne status [FRAME-id]`
- `ariadne node (add|update|get|list|remove)`
- `ariadne edge (add|remove|list)`
- `ariadne waive|supersede|invalidate`
- `ariadne gate|verify`
- `ariadne freshness|coverage|briefing|delta|doctor`
- `ariadne report|narrate|viz`
- `ariadne template (init|apply|list|diagnose|contradict|transition|freshness)`
- `ariadne merge-driver|merge-resolve|merge-setup|merge-doctor|merge-check|merge-sync`
- `ariadne install [--global] [--check]`

#### Branch B: Metis Knowledge Substrate & Skill Synthesis (`ariadne metis <action>`)
- **Coordinator:**
  - `ariadne metis compose start --request <file> --out <analysis-root>`
  - `ariadne metis compose status --run <id>`
  - `ariadne metis compose prepare --run <id> --stage S01..S09`
  - `ariadne metis compose show --request <id>`
  - `ariadne metis compose submit --run <id> --submission <file>`
  - `ariadne metis compose continue --run <id>`
  - `ariadne metis compose compile --run <id>`
  - `ariadne metis compose rebase --run <id> --base <gen> --expected-revision <rev>`
  - `ariadne metis compose seal --input <seal-input.json>`
  - `ariadne metis compose activate --generation <id> --workspace-root <root>`
  - `ariadne metis compose recover --activation <id>`
  - `ariadne metis compose rollback --target-generation <id>`
  - `ariadne metis compose replay --request <file> --receipts <dir>`
  - `ariadne metis compose trial-plan|submit-receipts|eval-summary|verify-fidelity|workflow-proposal`
- **Navigation:**
  - `ariadne metis nav (version|open|catalog|show|recommend|route|load|next|example|inventory|candidate compile)`
- **Substrate State & Ingestion:**
  - `ariadne metis status [--format json|human]`
  - `ariadne metis resume-assimilation --submission <path> [--session-id <id>]`
- **Operational Pipeline Actions:**
  - `ariadne metis sync|analyze|validate|compare|reconstruct|visualize|synthesize|eval|daemon`
- **Verification:**
  - `ariadne metis verify` (replaces/aliases `ariadne talos verify`)

#### Purged CLI Surfaces:
- `evolution-lab` (entire binary deleted).
- `ariadne lab` (bridge deleted).
- `ariadne metis digest` & `ariadne digest` (syntax errors deleted; points to `ariadne metis compose start`).
- 13 legacy runner stubs in `runner.ts` (`prepare`, `submit`, `continue`, `basis-*`, `core-*`, `roundtrip-*`, `replay`) deleted.
- Dead `runMattIngest` / `runGsdIngest` helpers removed or properly routed.

---

### 3.3 Storage Root and Layout Specification

The default storage constant in code is defined as:
```ts
export const DEFAULT_METIS_STORAGE_DIR = ".ariadne/metis" as const;
```

#### Directory Structure:
```
.ariadne/
├── GRAPH.jsonl                      # Canonical append-only epistemic event log (tracked)
├── cards/                           # Structured diagnostic/decision cards (tracked)
└── metis/                           # Metis knowledge substrate & CAS (gitignored)
    ├── snapshots/                   # Mirrored git bare repositories & source.tar
    ├── composition/                 # Coordinator run state, manifests (S00-S09), receipts
    ├── substrate/                   # Metis canonical substrate:
    │   ├── index.json               # Substrate index
    │   ├── skills/<slug>/           # Micro-skill units
    │   ├── projections/             # Command projections
    │   └── thread/                  # Ariadne's Thread:
    │       └── master-thread.json   # Canonical optimal workflow thread
    ├── navigation/                  # Derived projections for host agents:
    │   ├── generation-manifest.json
    │   ├── master-path.json         # Golden Path projection
    │   └── skill-catalog.json
    └── daemon/                      # Continuous polling audit ledger
```

#### Gitignore Invariant:
`.gitignore` MUST contain:
```gitignore
.ariadne/metis/
.harness-lab/
```

---

### 3.4 Source Code Directory Layout

The implementation of Metis is moved to its own top-level module:
- `src/evolution-lab/` ➔ **`src/metis/`**
- Submodules:
  - `src/metis/cli/` (dispatcher for `ariadne metis` actions)
  - `src/metis/composition/` (coordinator, stages S00–S09, activation)
  - `src/metis/navigation/` (navigation engine and projections)
  - `src/metis/substrate/` (Metis substrate and index store)
  - `src/metis/extraction/` (AST parser and decomposition engine)
  - `src/metis/synthesis/` (Chimera synthesis engine)
  - `src/metis/reconstruction/` (Proteus dispatcher, Moirai threading engine)
  - `src/metis/talos/` (Talos barrier verification oracle)
  - `src/metis/daemon/` (upstream polling daemon)

---

### 3.5 Documentation Reorganization

1. **`README.md`:**
   - Update quickstart to use `ariadne metis <command>`.
   - Purge all references to `evolution-lab` CLI and `ariadne lab`.
   - Update links from `./docs/evolution-lab-cli.md` to `./docs/metis-cli.md`.
2. **`docs/metis-cli.md`:**
   - Renamed from `docs/evolution-lab-cli.md`.
   - Title: `# Metis CLI Reference`.
   - Rewritten to document `ariadne metis compose`, `ariadne metis nav`, etc.
3. **`CONTEXT.md`:**
   - Update Greek Mythological Taxonomy to codify the Two-Tier Demarcation Principle:
     - Clarify that Daedalus is an architectural analysis persona and cognitive skill, not a CLI binary.
     - Clarify that Metis is the knowledge substrate and CLI subcommand namespace (`ariadne metis`).
   - Fix storage paths: update references from `.harness-lab/` to `.ariadne/metis/`.
   - Fix resume CLI command: cite `npm run assimilate --resume <id> --submission <file>`.

---

### 3.6 Automated Architecture Drift Guard

A dedicated architecture test suite is created at `tests/architecture/framework-naming-invariants.test.ts` (executed via `npm run test:arch`):

1. **Single-Binary Invariant:** Asserts `Object.keys(packageJson.bin)` equals `['ariadne']`.
2. **Script Parity Invariant:** Scans `CONTEXT.md`, `README.md`, and `docs/*.md` using regex `npm run ([a-zA-Z0-9:-]+)` and asserts that every cited script key is defined in `package.json:scripts`.
3. **Command Parity Invariant:** Scans documentation for `ariadne metis <subcommand>` and asserts the subcommand exists in `src/metis/cli/` dispatch definitions.
4. **Purged Surface Invariant:** Asserts that neither `evolution-lab` nor `ariadne lab` appears in any documentation file as an operational command recommendation.
5. **Storage Invariant:** Asserts zero occurrences of string `".harness-lab"` in active `src/` code.

---

## 4. Four-Phase Tracer-Bullet Migration Plan

### Phase 1: CLI and Package Consolidation
- **Scope:** `package.json`, `src/cli/index.ts`, `src/cli/commands/metis.ts`, `src/cli/commands/lab.ts`, runner stubs.
- **Actions:**
  - Delete `"evolution-lab"` from `package.json:bin`.
  - Add `"assimilate"` to `package.json:scripts`.
  - Wire all coordinator (`compose`), navigation (`nav`), and operational commands directly into `ariadne metis <action>`.
  - Delete `src/cli/commands/lab.ts` and remove `ariadne lab` from `src/cli/index.ts`.
  - Delete 13 disabled/proposal runner command stubs.
  - Delete `metis digest` and the top-level `digest` alias.
  - Add `ariadne metis compose policy` so the mandatory S11 approval policy is pinnable without importing package internals.
- **Verification:** `npm run typecheck:src` && `npm test`.

### Phase 2: Storage and Source Directory Migration
- **Scope:** `src/evolution-lab/` ➔ `src/metis/`, storage constants, `.gitignore`.
- **Actions:**
  - Rename `src/evolution-lab/` to `src/metis/`.
  - Update `DEFAULT_HARNESS_LAB_DIR` to `DEFAULT_METIS_STORAGE_DIR = ".ariadne/metis"`.
  - Update storage resolution across all 19 files.
  - Update `.gitignore` with `.ariadne/metis/`.
- **Verification:** `npm run typecheck:src` && `npm test` && `npm run test:arch`.

### Phase 3: Documentation and Domain Glossary Alignment
- **Scope:** `CONTEXT.md`, `README.md`, `docs/evolution-lab-cli.md` ➔ `docs/metis-cli.md`.
- **Actions:**
  - Rename `docs/evolution-lab-cli.md` to `docs/metis-cli.md` and rewrite all command examples to `ariadne metis <cmd>`.
  - Update `README.md` with unified `ariadne metis` CLI documentation.
  - Update `CONTEXT.md` glossary with the Two-Tier Demarcation Principle, `.ariadne/metis/` paths, and Daedalus role definition.
- **Verification:** `npm run docs:test`.

### Phase 4: Architectural Drift Guard Implementation
- **Scope:** `tests/architecture/framework-naming-invariants.test.ts`.
- **Actions:**
  - Implement `tests/architecture/framework-naming-invariants.test.ts` enforcing binary, script parity, command parity, and legacy purge invariants.
  - Verify suite runs in < 150ms under `npm run test:arch`.
- **Verification:** `npm run test:arch` returns green.
