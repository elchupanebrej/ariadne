# Shared-Core Skill Synthesis and Generation Activation

**Status: accepted.**

**Date: 2026-10-21**

**Authority:** Adopted by user directive `/implement-spec all ready-for-agent open tickets` on 2026-10-21, authorizing the transition of the proposed decision amendments in `.scratch/shared-core-synthesis-redesign/adr-amendments.md` into normative architectural policy.

## Context

The repository provides digestion, assimilation, and navigation capabilities for agent skills. Diagnostic investigations (D00–D25, recorded in `.scratch/skill-synthesis-defect/diagnosis.md`) revealed that the existing public pipelines lacked a mandatory, evidence-bound accepted-result bridge. Disparate pipelines could declare success, create package artifacts, or pass synthetic tests without performing atomic semantic decomposition, complete cross-source adjudication, executable source reconstruction using a shared substrate, or empirical evaluation of universal workflows.

This decision establishes Canonical IR v2 accepted results as the single semantic authority, introduces a deterministic composition coordinator connecting external evidence to pure compilers, and enforces single-pointer atomic generation activation with supported-reader pinning.

## Relationship to Prior Decisions

| Prior Decision | Relationship and Scope |
| --- | --- |
| [ADR-0017](0017-epistemic-graph-as-sole-public-interface.md) | **Satisfied, unchanged.** All epistemic graph interactions continue exclusively through `EpistemicGraph`. Composition run/CAS artifacts are lab analysis models; no second graph driver, public raw locking API, or delivery ledger is introduced. |
| [ADR-0018](0018-epistemic-focus-and-host-owned-operations.md) | **Satisfied, unchanged.** The Thread and proposals are analysis outputs, not an in-process workflow scheduler or delivery runtime. Prepare, submit, and next are explicit host handoffs. The host agent owns model choice, actual execution, delivery workflow state, queues, retries, and permissions. Generation pinning guarantees artifact consistency for reader tools. |
| [ADR-0025](0025-dual-target-reconstruction-and-differential-fidelity-oracles.md) | **Partially amended and clarified.** Exact source archival restoration is strictly separated from executable native/portable source reconstruction built from shared definitions. Archive byte equality cannot substitute for common-core reuse or behavioral reconstruction. Both outputs remain required under their respective claims. Tier 1/2 fidelity thresholds (zero fatal violations, pass-rate delta ≥ -0.05, trajectory similarity ≥ 0.85, token ratio ≤ 1.15×) apply to source-faithful reconstructions. Universal-quality comparison is evaluated separately against task rubrics. |
| [ADR-0031](0031-external-agent-controlled-llm-semantic-judgment.md) | **Satisfied, unchanged.** The external agent controls the prepare → judge → submit tool loop for semantic decisions (atomization, independence, class consistency, composition, workflow, and qualitative scoring). Complete declared comparison scope is conserved. CLI performs deterministic preparation, validation, and continuation only, with zero internal model callbacks. |
| [ADR-0032](0032-semantic-independence-of-canonical-components.md) | **Satisfied, unchanged.** Canonical components require explicit semantic non-redundancy and whole-source coverage. Basis category assignment alone does not establish independence. A semantic atom contributes distinct meaning; an executable micro-skill bundle packages one operational responsibility. |
| [ADR-0033](0033-epistemic-skill-digestion-and-synthesis-substrate.md) | **Partially amended.** Retains dual representation, anchored external semantics, modal cores, and modular reconstruction, with specific replacements detailed below. |
| [ADR-0036](0036-conflict-judgment-boundary-and-synthesis-retirement.md) | **Amended in clause 3.** `ariadne metis synthesize` is retired; compose is the only synthesis path, and explicit conflict resolutions are recorded at S04. |

## Normative Replacement Clauses for ADR-0033

### 1. Dual Substrate Representation and Semantic Units

ADR-0033 Invariant 1 is amended:

> The authoritative semantic substrate is a versioned Canonical IR accepted-result set containing source witnesses, class and instance identities, realization recipes, and empirical evidence receipts. Its physical mirror is a deterministic immutable generation projection.
>
> Semantic atoms contribute non-redundant meaning; executable micro-skill bundles compose one operational responsibility with its required atoms and assets. Source realizations reference shared bodies plus accepted bindings and deltas; restored original archives remain separate. Structural checks, semantic judgments, and host behavioral executions have distinct claim-bound receipts. Test-file presence is never treated as verified behavior.

### 2. Modal Composition and Invariant Invariance

ADR-0033 Invariant 3 is amended:

> Externally judged common invariants may be parameterized into valid alternative modes with complete bodies, typed guards, and preserved source contracts. Genuine contradictions remain visible and isolated until resolved.
>
> A valid source-only profile does not grant eligibility for the canonical workflow. Unsafe or unsupported source obligations prevent full source-realization acceptance; no compiler or renderer may silently select strictness levels, source priority, or arbitrary defaults. Frontmatter mode declarations (`modes: [...]`) must bind to accepted `ModeDefinition` references.

### 3. CLI and Composition Lifecycle

ADR-0033 Invariant 5 is amended:

> A deterministic composition coordinator connects sealed discovery, accepted atomization and independence, complete relation and core judgments, shared and source realization compilation, source fidelity, whole-workflow proposal and evaluation, navigation, and complete generation approval.
>
> The canonical CLI entrypoint is `evolution-lab compose` (with `ariadne lab` forwarding to it). External semantic and execution steps are requested from and submitted by the host. Legacy commands (`ariadne digest`, `assimilate`, `replay`, `synthesize`) operate as lower-level proposal or archive adapters and cannot independently activate unapproved partial results. Approval requires the conjunction of all mandatory scoped obligations; pending or unavailable evidence fails closed.

### 4. Activation and Discovery Ownership

The substrate introduces single-pointer generation activation:

> All contributing source revisions, accepted judgments, shared bundles, source realizations, workflow graphs, evidence receipts, and navigation metadata form one immutable generation closure (`.agents/generations/<gen_id>/`).
>
> An atomic pointer replacement (`.agents/active` -> `generations/<gen_id>`) is the sole visibility commit point. Supported readers pin the immutable generation root for multi-file operations. The `.agents/skills` discovery projection resolves through that active generation, preserving unmanaged skills via explicit passthrough entries.
>
> In-place filesystem layouts that do not support atomic pointer swapping or symlink pinning must fail closed with an explicit diagnostic blocker, or target an isolated supported workspace.

## Domain Vocabulary & Basis Precedence

1. **Named Canonical Basis Order**: The canonical metamodel uses nine named categories:
   - `B1 Contracts`
   - `B2 Operations`
   - `B3 Workflows`
   - `B4 Traits`
   - `B5 Policies`
   - `B6 Artifacts`
   - `B7 State`
   - `B8 Adapters`
   - `B9 Verification`
   Unversioned legacy numeric metadata must never be reinterpreted as verification; verification is strictly `B9 Verification`.

2. **Core Concept Disambiguation**:
   - **Semantic Atom**: A fine-grained, source-bound AST component capturing a single meaning or constraint (across B1–B9); not required to be independently executable.
   - **Executable Bundle**: A discrete, runnable micro-skill packaging a single operational responsibility, its required atoms, localized scripts, templates, and dependencies.
   - **Source Realization**: A compiled executable representation of an original source skill constructed from shared bundle definitions plus source-specific recipes, deltas, and mode bindings.
   - **Original Source Archive**: A byte-accurate, hash-verified restoration of source files preserving exact permissions and symlink targets.
   - **Ariadne's Thread**: The analyzed canonical workflow graph and state transition matrix, evaluated against empirical evidence and Pareto resource efficiency, interpreted by the host.
   - **Platform Overlay**: Harness-specific configuration adapters (hooks, command aliases, environments) for specific host platforms.
   - **Evidence Method / Rung**: Discrete rungs on the Evidentiary Ladder (e.g. AST structural checks vs external LLM semantic judgment vs host behavioral execution vs differential fidelity) bound to specific falsifiable claims.
   - **Completion**: The strict conjunction of all mandatory requirements (R01–R10); missing evidence or partial progress cannot report overall synthesis completion.

## Requirements Traceability (R01–R10)

| Requirement | Production Implementation Seam | Required Proof & Bound Claims |
| --- | --- | --- |
| **R01 Source scope** | Sealed ingestion → inventory/discovery request | Immutable source revisions pinned; complete inventory of skills, commands, support assets, and exclusions with reasons. |
| **R02 Decomposition** | Source atomization → basis independence audit | Externally judged responsibility, atomicity, coverage, and non-redundancy; category assignment alone does not establish independence. |
| **R03 Shared core** | Complete scope comparison → class consistency audit | Every atom resolved into context-scoped shared, delta, mode, source-only, or contradiction; no heuristic pruning. |
| **R04 Source realizations** | Modal realization plans → Proteus compilation | Every source skill compiled from shared bundles + recipes; loader traces confirm common definition resolution; archive fallback rejected. |
| **R05 Fidelity** | Structural checks → semantic & differential fidelity | Byte conservation, structural closure, semantic fidelity, and differential host execution separately established on actual realizations. |
| **R06 Universal path** | Whole-workflow proposals → trial evaluation → selection | One canonical workflow graph with justified default and conditional branches; all source practices accounted for; no preseeded Thread. |
| **R07 Quality choice** | Scoped trials → Talos non-compensatory gates | Claims bound to tasks, rubrics, hard constraints, comparison subjects, and receipts. Inconclusive trials remain inconclusive. |
| **R08 Navigation** | Navigation compiler → installed navigator handoff | Discoverable `.agents/skills` projection, catalog, Master Path, and fresh-host-callable navigator with documented handoff. |
| **R09 Activation** | Sealing → atomic pointer activation & recovery | Complete generation closure activated atomically via single pointer; crash safety, rollback, and reader pinning verified. |
| **R10 Completion truth** | Unified `CompletionReport` across entrypoints | Conjunction of all required obligations reported individually; partial progress cannot return overall synthesis completion. |

## Consequences

- Direct public writers (`ariadne digest`, `assimilate`, `replay`, `synthesize`, daemon) are deprecated as autonomous activation authorities; they must route through the composition coordinator or emit unactivated proposals.
- All approved generations are immutable and content-addressed under `.agents/generations/`.
- Reader operations pin the active generation to prevent tearing across concurrent updates.
- Verification and test assertions require claim-bound receipts; test-file presence alone does not satisfy behavioral claims.
