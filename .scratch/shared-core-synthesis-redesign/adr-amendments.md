# Proposed decision amendments for shared-core synthesis

Status: proposed
Date: 2026-10-21
Parent: [spec.md](spec.md)

This is a reviewable amendment set, **not** an accepted ADR and not an edit to historical accepted decisions. On adoption, create the next available sequential ADR in `docs/adr/` using that directory's then-current numbering and reference the partial amendments below. Update CONTEXT and affected old specs in the same implementation series. Preserve historical records and link superseded clauses rather than rewriting their history. No new ADR number is reserved by this scratch design.

## Context and selected decision

The accepted substrate architecture already requires shared semantic atoms, anchored clustering, modes, modular reconstruction and source preservation. Current public pipelines do not require the evidence that establishes these properties. [Current reproduction](evidence/probes-current.json) and [source hashes](evidence/source-freshness.json) support the integration defect; they do not prove any specific semantic merging or universal path is correct.

Adopt Canonical IR v2 accepted results as semantic authority, use one deterministic analysis coordinator to connect external evidence work to pure compilers, and activate immutable complete generations through one pointer. Compare alternatives and trade-offs in [spec §2](spec.md#2-re-grounding-and-architectural-selection). Retain existing useful stage engines; retire independent writers and semantic heuristics from approved paths.

## Decision-by-decision disposition

| Existing decision | Disposition and exact scope |
| --- | --- |
| [ADR-0017](../../docs/adr/0017-epistemic-graph-as-sole-public-interface.md) | **Satisfied, unchanged.** All epistemic graph reads/writes use `EpistemicGraph`. Composition run/CAS artifacts are bounded lab analysis; no second graph driver, public raw locking API or delivery ledger. Add architecture tests for new imports/writers. |
| [ADR-0018](../../docs/adr/0018-epistemic-focus-and-host-owned-operations.md) | **Satisfied, unchanged; clarify application.** Thread/proposals are analysis outputs, not a workflow runtime. Prepare/submit/next are explicit host handoffs. The host owns model choice, actual execution, delivery workflow state and retries/scheduling. Generation pinning/activation protects artifact consistency; it is not a host snapshot manager. Native integration support requires the stated pilot. |
| [ADR-0025](../../docs/adr/0025-dual-target-reconstruction-and-differential-fidelity-oracles.md) | **Partial amendment/clarification required.** Separate exact archive restoration from executable native/portable source reconstruction built from shared definitions. Both outputs remain required where their claims apply; archive byte equality cannot prove common-core reuse or behavioral reconstruction. Keep Tier 1/2 and the existing source-fidelity thresholds. Universal-quality comparison is an additional track without source trajectory imitation as its objective. Native overlays beyond a concrete source-baseline requirement remain out of scope. |
| [ADR-0031](../../docs/adr/0031-external-agent-controlled-llm-semantic-judgment.md) | **Satisfied, unchanged.** Atomization/independence/class consistency/composition/workflow/qualitative choices all use external prepare → judge → submit. Complete declared scope is conserved, including negative/no-overlap cells. Host-supplied empirical receipts remain distinct. Remove legacy internal classifier callbacks and lexical/keyword semantic decisions from accepted paths. |
| [ADR-0032](../../docs/adr/0032-semantic-independence-of-canonical-components.md) | **Satisfied, unchanged.** Require explicit semantic non-redundancy and whole-source coverage. B1–B9 categories and package size do not prove independence. Clarify that a semantic atom need not be independently executable; a micro-skill bundles a single operational responsibility and its dependencies. |
| [ADR-0033](../../docs/adr/0033-epistemic-skill-digestion-and-synthesis-substrate.md) | **Partial amendment required.** Retain dual representation, anchored external semantics, modal cores and modular reconstruction. Replace B7 autonomous-suite/rank assumptions, independent digest activation, unconditional merge of conflicts into modes, and fixed mutable physical paths with the clauses below. |

## Normative replacement clauses for adoption

### A. ADR-0033: dual representation and semantic unit

Replace invariant 1 with:

> The authoritative semantic substrate is a versioned Canonical IR accepted-result set with source witnesses, class/instance identities, realization recipes and evidence. Its physical mirror is a deterministic immutable generation projection. Semantic atoms contribute non-redundant meaning; executable micro-skill bundles compose one operational responsibility with its required atoms/assets. Structural checks, semantic judgments and host behavioral execution have distinct claim-bound receipts. Test-file presence is not verification.

The accepted common body lives once in the canonical bundle closure. Source realizations reference that body plus accepted bindings/deltas. Restored original archives remain separate. `.harness-lab/substrate/skills` may remain a compatibility read alias through the active generation, not a writable semantic authority.

### B. ADR-0033: modal composition

Replace invariant 3's universal reconciliation implication with:

> Externally judged common invariants may be parameterized into valid alternative modes with complete bodies, typed guards and preserved source contracts. Genuine contradictions remain visible and isolated until resolved. A valid source-only profile does not grant eligibility for the canonical workflow. Unsafe or unsupported source obligations prevent full source-realization acceptance; no renderer silently chooses strictness, source priority or arbitrary defaults.

Keep frontmatter mode discovery, but bind it to accepted ModeDefinition refs. A label list alone is not a mode implementation. Generalize equivalence to reviewed contextual and partial/many-to-many factoring while preserving source IDs and independent residual meaning.

### C. ADR-0033: CLI and acceptance lifecycle

Replace invariant 5 with:

> A deterministic composition coordinator connects sealed discovery, accepted atomization/independence, complete relation/core judgments, shared/source realization compilation, source fidelity, whole-workflow proposal/evaluation/selection, navigation and complete generation approval. External semantics/execution are requested and submitted by the host. `ariadne digest` and existing lab commands are adapters or lower-level proposal/archive tools and cannot independently activate partial results. Approval requires all mandatory scoped obligations; pending or unavailable evidence is never a pass.

The proposed canonical lab grammar is `evolution-lab compose`; `ariadne lab` forwards to it. No additional human confirmation is required merely for a deterministic reversible analysis step. Actual permissions and user checkpoints remain host decisions. This supersedes any inference that “interactive confirmation gates” can replace semantic or empirical evidence.

### D. ADR-0025: reconstruction guarantees

Add:

> Exact source archival conservation and shared-core executable reconstruction are different products. The source archive restores original bytes, executable modes and symlink target/type. Portable and required native source realizations compile from the accepted shared bundles, source-specific recipes, modes, context and support assets, and are the subjects of semantic/differential fidelity evaluation. Both sources must actually resolve the same accepted common definitions. Re-copying a source archive with attached core metadata does not establish this guarantee.

Preserve zero fatal contract violations, pass-rate delta ≥ -0.05, trajectory similarity ≥ 0.85 and tokens ≤ 1.15× baseline for source-faithful comparisons, with per-skill/task strata and explicit zero-denominator handling. Do not apply trajectory imitation to improvements intentionally changing the universal workflow. An unavailable baseline/runner is an unresolved obligation, not evidence of fidelity.

### E. Activation and discovery ownership (ADR-0033 extension)

Add:

> All source revisions, accepted judgments, shared bundles, source realizations, workflow, evidence and navigation form one immutable generation closure. One atomic active-pointer replacement is the visibility commit point. Supported readers pin its immutable root for multi-file operations. `.agents/skills` remains the discovery projection and resolves through that same generation, with unmanaged skills preserved as explicit passthrough entries. Native host discovery overlays require a concrete requirement and pilot. Filesystem support and crash/recovery guarantees must be demonstrated; sequential copies with rollback do not provide concurrent snapshot isolation.

This changes physical path ownership and deployment/migration conventions, not the requirement to preserve unmanaged files or detect slug conflicts. One-time namespace migration is quiescent, backed up and reversible. Unsupported in-place filesystem layouts return a blocker or use an isolated target workspace; they do not silently downgrade atomicity.

## Precedence reconciliation outside ADR text

| Prior contract | Conflict / amendment needed at adoption |
| --- | --- |
| `CONTEXT.md`: B7 Verification, basis list | Use current metamodel named order: B1 Contracts, B2 Operations, B3 Workflows, B4 Traits, B5 Policies, B6 Artifacts, B7 State, B8 Adapters, B9 Verification. Store named categories/version. Never reinterpret unversioned old numbers automatically. |
| CONTEXT: micro-skills “atomic”; exemplar highest rank; self-optimizing path | Distinguish semantic atom vs executable bundle. Exemplars/paths require scoped evidence and accepted decisions; declared rank is not authority, and optimization never waives hard requirements. |
| CONTEXT: runtime interception/context inferer | Describe host-invoked deterministic dispatch and explicit typed context/checkpoints. No hidden interception, host loop or unsupported compatibility default. |
| [Assimilation spec](../epistemic-skill-assimilation/spec.md): threshold/Top-K and exact-hash fast path | Diagnostics can order work. Complete comparison scope needs explicit accepted dispositions, including byte-identical cross-source atoms with possibly different surrounding context. Exact structural evidence can be reused; semantic claims need all unchanged dependencies or an accepted rebinding witness. ADR-0031 already overrides heuristic semantic exclusions. |
| Assimilation spec: unconditional evidence-rank displacement, 15% hysteresis, default Thread/templates | Replace unconditional promotion with claim/task-bound non-compensatory evaluation. Retain 15% only as optional local stability policy after comparable hard/quality gates. Whole-graph synthesis is mandatory and can change topology. |
| Assimilation spec: B7 tests, zero-residue rollback, mutable promoted paths | Use named Verification category and actual method/rung receipts. Preserve failed evidence for replay. Adopt pointer commit-point truth and guarded rollback, not a promise that a post-commit crash never activated anything. |
| [Navigation spec](../skill-navigation/spec.md): approved substrate/Thread assumption | **Preserved.** This design supplies the missing upstream acceptance. Keep Pareto ranking, shortlist/clarification rules, explicit automatic mode, declared transitions/bypasses, context validity and no partial route. |
| Navigation spec: `.agents/skills` output ownership and sequential reconciliation | Keep discovery namespace, unmanaged preservation, slug conflicts, drift and generation freshness. Amend physical projection mechanism to a single generation-linked root and pinned reads for the broader atomicity guarantee. Native manifests stay separate. |
| Canonical `.planning/ariadne` FRAME/DEC | Preserve modular/anchored/modal intent. Record a follow-up decision via the public graph API only after adoption. Existing locked status with PROPOSED provenance is intent, not delivered empirical proof. |

## Consequences and open authority

The amendment increases schema/migration work and requires host-execution receipts before full completion. It also makes stalled semantic/evaluation work explicit, permits correct inconclusive outcomes, and gives all public entrypoints one reviewable success contract. Existing lower-level tests/helpers remain useful under accurately scoped claims.

The proposed physical discovery migration is the largest deployment trade-off. Its acceptance depends on filesystem and host discovery pilots; this design does not assume every host follows root symlinks. A concrete host unable to use that projection requires an explicitly designed coherent adapter, or an isolated supported workspace. No such adapter is claimed here.

The current session selects this architecture as a proposal. User review/adoption of these explicit decision changes is distinct from performing implementation or activating a generation; neither is silently accomplished by writing this document.
