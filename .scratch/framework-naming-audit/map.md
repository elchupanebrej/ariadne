# Framework Naming Audit: Wayfinding Map

Labels: wayfinder:map

## Destination

Produce a single, coherent framework naming specification (`.scratch/framework-naming-audit/spec.md`), domain ADR (`docs/adr/`), and tracer-bullet migration tickets under `.scratch/framework-naming-audit/issues/` that establish `metis` as the canonical public/tool name, retire `evolution-lab` as the public framing, align CLI entry points, domain entities, storage paths, and documentation, and introduce an automated drift invariant.

## Notes

- Domain: Ariadne epistemic reasoning framework, Metis knowledge substrate, CLI tooling, and agent skills.
- Hard constraint: `metis` is the canonical public/tool name; `evolution-lab` must not remain the primary public framing; names must form one coherent conceptual system.
- Non-breaking compatibility: `ariadne` bin remains intact; `evolution-lab` retained via compatibility alias until formal deprecation.
- File system & 9p git constraints: Never run porcelain git commands (`git status`, un-cached `git diff`, `git commit`). Use plumbing commands (`git diff-tree`, `git ls-files -s`, `git cat-file`).
- Verification: Any `src/` changes require `npm run typecheck:src` and `npm run test:arch`.
- Language: Discuss decisions in Russian; record map artifacts, issues, specs, ADRs, and documentation in English.
- Skills: Consult `domain-modeling`, `grilling`, `ariadne-prime`, and `code-review`.
- Handoff source: `/tmp/ariadne-framework-naming-audit-handoff.md`.

## Decisions so far

<!-- Closed tickets are indexed here by title and one-line gist. -->

- [Mechanical Naming Inventory](issues/01-mechanical-naming-inventory.md) — Assembled exhaustive repository inventory in [naming-inventory.md](naming-inventory.md), uncovering package/binary skews, CLI fragmentation, `.harness-lab` hardcoding, and ghost scripts (`npm run assimilate`).
- [Divergence and Inconsistency Audit](issues/02-divergence-and-inconsistency-audit.md) — Published divergence report in [findings.md](findings.md) detailing 10 critical conflicts (DIV-01 through DIV-10) with file:line citations across public framing, command surface contradictions, ghost scripts, and dead CLI stubs.
- [Binary and CLI Entry Point Model](issues/03-binary-and-cli-entry-point-model.md) — Standardized on a single canonical binary `ariadne` with the entire skill/substrate surface consolidated under `ariadne metis <command>`; `evolution-lab` binary and `ariadne lab` retained as deprecation forwarding shims.
- [Domain Taxonomy vs Functional Surface](issues/04-domain-taxonomy-vs-functional-surface.md) — Established the core demarcation: "Mythology is for skills, operational level is for CLI"; all terminal subcommands are strictly functional under `ariadne metis <action>`, while Greek entities govern agent skills, cognitive personas, and internal engine classes.
- [Storage Root and Artifact Paths](issues/05-storage-root-and-artifact-paths.md) — Consolidated all substrate, CAS snapshots, composition runs, and navigation projections under a single unified root `.ariadne/metis/` with graceful `.harness-lab/` legacy fallback, ensuring 1:1 symmetry with `ariadne metis` CLI commands.
- [Deprecation Policy and Drift Invariant](issues/06-deprecation-policy-and-drift-invariant.md) — Adopted clean-cut policy waiving backwards compatibility (package has no external users): immediate removal of `evolution-lab` binary, purge of 13 legacy CLI stubs, migration of `src/evolution-lab/` to `src/metis/`, and addition of an architectural invariant test (`tests/architecture/framework-naming-invariants.test.ts`) enforcing documentation-to-CLI parity.
- [Canonical Naming Specification and ADR](issues/07-canonical-naming-spec-and-adr.md) — Synthesized all locked decisions into normative [spec.md](spec.md), architectural decision record [ADR-0035](../../docs/adr/0035-canonical-framework-naming-and-metis-alignment.md), and 4 tracer-bullet implementation issues (08–11).
- [Migrate CLI and Package Manifest](issues/08-migrate-cli-and-package-manifest.md) — Completed Phase 1 in commit `ba2dcd40b7c1f63e26247dce2e2c97837ae3c324`: removed `bin/evolution-lab` and `ariadne lab`, registered `npm run assimilate`, routed subcommands to `ariadne metis`, purged 13 legacy runner stubs, and routed retired `digest` to `ariadne metis compose start`.
- [Migrate Storage Root and Source Directory](issues/09-migrate-storage-root-and-source-directory.md) — Completed Phase 2 in commit `fc39448f8b1c540072e683a5174c8941d288607f`: renamed `src/evolution-lab/` to `src/metis/` and `tests/evolution-lab/` to `tests/metis/`, updated all imports, defined `DEFAULT_METIS_STORAGE_DIR = ".ariadne/metis"`, updated storage path resolvers, and added `.ariadne/metis/` to `.gitignore`.
- [Align Documentation and Domain Glossary](issues/10-align-documentation-and-domain-glossary.md) — Completed Phase 3 in commit `f90d5629a31921b4d2bf6e36d2c240aab59d100d`: codified Two-Tier Demarcation Principle and clarified Daedalus/Metis in `CONTEXT.md`, renamed `docs/evolution-lab-cli.md` to `docs/metis-cli.md`, updated `README.md` and `.agents/skills/`, and aligned command invocations.
- [Implement Architectural Drift Invariant](issues/11-implement-architectural-drift-invariant.md) — Completed Phase 4 in commit `896461dc8f9a551ddf07727115b220afecd343ae`: implemented `tests/architecture/framework-naming-invariants.test.ts` enforcing Single Binary, Script Parity, Command Parity, Legacy Purge, and Storage invariants in ~28ms.

## Specification

The route charted by this map is fully specified in [Canonical Framework Naming Specification: Ariadne & Metis](spec.md) and [ADR-0035](../../docs/adr/0035-canonical-framework-naming-and-metis-alignment.md).

Execution proceeds across 4 implementation tickets:
- [08-migrate-cli-and-package-manifest.md](issues/08-migrate-cli-and-package-manifest.md) — Phase 1: CLI & Package Consolidation
- [09-migrate-storage-root-and-source-directory.md](issues/09-migrate-storage-root-and-source-directory.md) — Phase 2: Storage & Source Directory Migration
- [10-align-documentation-and-domain-glossary.md](issues/10-align-documentation-and-domain-glossary.md) — Phase 3: Documentation & Domain Glossary Alignment
- [11-implement-architectural-drift-invariant.md](issues/11-implement-architectural-drift-invariant.md) — Phase 4: Architectural Drift Guard Implementation

## Not yet specified

<!-- Fog of war: in-scope fog you can't ticket yet; graduates as the frontier advances -->

_None: all previously unmodeled fog has graduated into normative specifications and implementation issues 08–11._


## Out of scope

<!-- Work ruled beyond the destination; closed, never graduates -->

- Rewriting underlying graph reasoning algorithms, composition CAS algorithms, or navigation engine semantics.
- Creating a general-purpose documentation linter, docsite generator, or background CI lint daemon.
- Breaking backwards compatibility for the existing published `ariadne` CLI binary.
