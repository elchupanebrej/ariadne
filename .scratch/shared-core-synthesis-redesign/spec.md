# Shared-core skill synthesis

Status: ready-for-agent
Type: design
Date: 2026-10-21
Implementation baseline: `dfcf3a755afc5ad37ecf65ad9fe60c09c52be108`
Design disposition: selected proposal; implementation and empirical acceptance remain pending.

## 1. Scope and authority

Implement a reusable capability that accepts overlapping versioned skill frameworks, extracts non-redundant semantic atoms, compiles executable bundles, reconstructs every source skill through the same shared substrate, derives and evaluates a universal engineering workflow, and activates the complete approved generation with discoverable navigation.

This document specifies the implementation. It does **not** claim that the acceptance frameworks have been semantically decomposed, reconstructed, evaluated, or activated. Semantic results must be produced by the external judge process, rather than supplied by this design as expected answers. Implementation tickets follow separately.

Read this document with:

- [Stage and API contracts](contracts.md), normative for identities, submissions, transitions, module ownership, and host handoff.
- [Defect coverage](defect-coverage.md), normative D01–D25 dispositions and falsifying acceptance cases.
- [Decision amendments](adr-amendments.md), proposed explicit changes to accepted decisions and older specifications.
- [Current evidence and limits](evidence/README.md), repository observations, reproduction, and design validation.

The requirement source is [the design request](../skill-synthesis-defect/next-session-prompt.md); R01–R10 and D00–D25 retain the meanings in [the diagnosis](../skill-synthesis-defect/diagnosis.md). Existing accepted ADRs govern until the proposed amendments are adopted. Conflicts are enumerated, not silently resolved by this spec's status line.

### 1.1 Behavioral acceptance

| Requirement | Required result |
| --- | --- |
| R01 | Immutable source revisions; complete inventories of skills, commands, support material, exclusions and reasons. |
| R02 | Source-bound atoms with externally judged responsibility, atomicity, coverage and non-redundancy; executable bundles assembled separately. |
| R03 | Complete relation scope; a genuinely shared accepted core; conserved extensions, modes and contradictions. |
| R04 | Every source skill has an executable realization built from those same shared definitions and source-specific bindings. |
| R05 | Byte conservation, structural closure, semantic fidelity and differential host execution are separately established on actual realizations. |
| R06 | One canonical workflow graph with a coherent default and justified conditional branches; every included/excluded practice has a disposition. |
| R07 | Quality choices cite tasks, rubrics, hard constraints, comparison subjects and receipts. Inconclusive results remain inconclusive. |
| R08 | Complete `.agents/skills` projection, catalog, Master Path and a fresh-host-callable navigator. |
| R09 | All contributing inputs, semantic results, source projections, bundles, workflow, navigation and attestations activate as one immutable generation. |
| R10 | Completion is the conjunction of required obligations, reported individually. Partial progress cannot return overall synthesis completion. |

The pinned acceptance corpus is:

| Source | Revision | Snapshot inventory |
| --- | --- | --- |
| `fmk:mattpocock-skills` | `49dd158d1076134a641b33efb035946536778336` | 38 source skills, 190 included files |
| `fmk:obra-superpowers` | `bb92a77741419a4ab5f06e711a283343f1ada0c3` | 15 source skills, 238 included files |

Framework ID, display name, slug, repository locator and revision are distinct fields. In particular, the Superpowers snapshot uses framework ID `fmk:obra-superpowers`, slug `superpowers`, and a historical local repository locator. An explicit registry alias may connect names; string substitution cannot establish identity. Neither the number nor meaning of shared atoms is prescribed in advance.

### 1.2 Preserved boundaries

Evolution Lab owns explicit analysis artifacts and deterministic compilation. The host owns model/provider selection, semantic invocation, actual agent execution, delivery workflow state, queues, retries, sessions, permissions and scheduling. A synthesis run manifest records analysis progress, never a host's delivery execution state. The Thread is an analyzed instruction artifact interpreted by the host, not a new scheduler or workflow service.

All epistemic graph access remains through `EpistemicGraph` under ADR-0017. The Canonical IR is Evolution Lab's domain model, not an alternate epistemic graph API. Analysis receipts may be linked to the existing canonical `.planning/ariadne` branch through the public graph API. No new graph driver, task ledger, provider callback or background agent loop is introduced.

## 2. Re-grounding and architectural selection

### 2.1 Current findings

[FACT] The 39 source/test hashes from the diagnosis match this checkout, including the same HEAD; see [freshness receipt](evidence/source-freshness.json). [MEASURED] The isolated reproduction again returns exit 1 with ten defect signals, the supplied-runner counterexample P10, and the Moirai capability boundary P11; see [current probes](evidence/probes-current.json). This is a successful reproduction of defects, not a passing synthesis test.

[FACT] Direct inspection confirms separate completion paths: `extractMicroSkills` creates metadata-only Policies records and assigns `TESTED`; `executeResumptionFlow` advances after applying a partial relation result; `ensureStagingArtifacts` copies/defaults the Thread, fabricates provenance coordinates, and creates tautological suites; navigation receives empty capability/evidence arrays. The snapshot reconstructor writes original bytes. Managed promotion is stronger than legacy promotion but still writes multiple canonical locations. These source locations remain those in the [original function map](../skill-synthesis-defect/module-gaps.md) and hash receipt.

[FACT] The canonical graph report still resolves to `.planning/ariadne/GRAPH.jsonl`: `FRAME-modular-skills` supports accepted anchored clustering and modal-core claims, derives from the proposed digestive architecture, and satisfies locked `DEC-digestive-substrate`. Its sole decision append references ADR-0033. The cards' provenance is `PROPOSED`; the report is [recorded here](evidence/frame-report.md). The freshness command reports **zero checked evidence sources**, so its clean count is not evidence of source freshness. Hash comparison supplies that narrower fact.

[FACT] The existing graphify graph is older than baseline, lacks navigation nodes, and the orientation query is truncated. It is [orientation evidence only](evidence/graph-orientation.txt). Current source and probes, rather than absent graph edges, support the module analysis.

The supported causal hypothesis is H02: independently authoritative pipelines lack a mandatory accepted-result bridge. The alternatives “only the wrong command”, “only old saved state”, and “only v1 Thread incompatibility” do not explain P01–P11 on fresh fixtures. Whether all source policies can be reconciled remains UNKNOWN until semantic judgment and realization evaluation. D20 and the saved index/provenance disagreements are migration inputs, not explanations that replace H02.

### 2.2 Structurally different candidates

| Criterion | A: adapters around every existing pipeline | B: Canonical IR accepted-result protocol with pure projections — selected | C: replace pipelines with an event-sourced semantic graph service |
| --- | --- | --- | --- |
| Mechanism | Keep digest, assimilation and replay as writers; reconcile after each path | Make evidence-bound IR results mandatory; one analysis coordinator and one activation authority | Move semantics, artifacts and lifecycle to a new unified graph/storage engine |
| Initial complexity | Small local edits, large cross-product of reconciliation paths | Versioned schemas and a coordinator; substantial compiler/validator work | Largest rewrite and compatibility surface |
| Identity conservation | Repeated bidirectional translation, ambiguous owner | Definition/instance identities conserved; indexes and files derived | Strong if fully migrated, requires rebuilding existing identity model |
| Source fidelity | Separate archival and executable paths can still diverge | Realization recipes and generated source views are required inputs to acceptance | Possible, but no present reconstruction advantage |
| Semantic completeness | Each path must implement the same barrier correctly | One scope and obligation model; all callers use it | Possible, with a new semantic ledger |
| Resume/replay | Several partial-state dialects and fast paths | Immutable stage results plus content-addressed external work requests | Natural event replay, but new storage semantics and migration |
| Migration | Cheap start; indefinitely retain bypass risk | Read old state as proposals; regenerate into new generations | Full import before use; largest rollback burden |
| Boundary risk | Continues D01/D24 unless every writer is changed | Bounded analysis protocol, no delivery runtime | Risks a second graph authority and expanding ADR-0018 scope |
| Falsifier | Any public writer can activate without accepted semantics | Any projection chooses semantics, duplicates live core bodies, or writes approved state directly | Requires a new graph engine despite existing IR/evidence capabilities |

Select B. Preserve sealed ingestion, evidence preparation, basis/core validators, useful IR entities, deterministic renderers, differential measurement helpers, Moirai chainability/replacement operations, and navigation conformance logic. Move semantic authority out of legacy digest/assimilation/synthesis heuristics into externally accepted IR plans. Move all approved-state writes to a generation activation boundary. Existing index classes become views of accepted definitions; they cease to make independent choices.

This deliberately increases up-front schema and validation work. It avoids reconciling two independent representations after publication. Full comparison has quadratic worst-case work; stable chunks and explicit reviewed block dispositions manage it without claiming that lexical filters are semantic proofs. A provider-specific runtime and a general event store are unnecessary.

### 2.3 Adversarial check of the selection

| Attack | Required response and rejection case |
| --- | --- |
| A new manifest merely renames the old index | Every compiler resolves immutable IR definition references; reject records with independent normative bodies or unresolved references. |
| “External judge” hides omitted source text | Requests enumerate complete source spans and comparison cells; accepted coverage must account for all. A judged list of convenient matches is insufficient. |
| Common core exists only in metadata | Load traces from both source realizations must resolve the same shared body artifact. Removing it must break both; neither may fall back to archives. |
| Bundle wrappers move the monolith elsewhere | Each bundle has one judged operational responsibility; source workflows compose bundles. Size is a usability guard only. |
| Quality selection replaces arbitrary ranks with arbitrary opinions | Require predeclared task/rubric trials and hard constraints. A semantic selection is labeled as judgment and cannot create an empirical superiority claim. |
| Pointer activation ignores discovery paths | `.agents/skills` and legacy read aliases resolve through the same pointer. Multi-open readers pin the resolved generation; unsupported filesystems block activation. |
| Resume consults a changed live index | A run pins its base generation. A changed active generation requires explicit rebase with invalidation, not an implicit merge. |

## 3. Authority and conserved identities

### 3.1 Object model

Canonical IR v2, extended in `metamodel/schema.ts`, is the authoritative semantic model. A multi-source accepted-result manifest references immutable per-source IR fragments and shared definitions. It federates existing IR objects rather than inventing a second semantic graph. `substrate/schema.ts` is a derived index schema, never a competing writable store of normative content.

| Object | Meaning and authority | Must not be confused with |
| --- | --- | --- |
| Source snapshot | Sealed bytes, modes, exclusions and revision identity | An executable shared-core reconstruction |
| Source skill version | Discovered user intent/command and all source obligations, scoped to snapshot | One atom or automatically one bundle |
| Semantic atom | One externally justified contribution of meaning, with applicability, constraints, dependencies and witnesses | A sentence fragment, AST chunk, category, or independently runnable package |
| Equivalence class / canonical definition | Reviewed equivalent meanings under explicit contexts; members retain source identities | Equality inferred from a name, hash, or transitive union alone |
| Executable micro-skill bundle | A single operational responsibility assembled from an entry operation and its required policy/contract/verification atoms and assets | An intact multi-phase source skill labeled “micro” |
| Source realization | Ordered/branched recipe binding shared bundles, source extensions, modes, aliases and context to reproduce one source skill | Original bytes with core IDs attached |
| Macro-workflow / Thread | Accepted instruction graph composing bundles with context, gates, conditions and terminal behavior | Host execution state or a predefined template |
| Platform overlay | Explicit environment bindings for a concrete host requirement | Shared semantic authority or a default native manifest generator |

B1–B9 retain the current metamodel names and order: Contracts, Operations, Workflows, Traits, Policies, Artifacts, State, Adapters, Verification. Store names and `basis_version`; bare numbers without a known dialect are invalid. Independence and completeness need their own semantic witnesses. **B9 Verification is a category; evidentiary rung 9 is a different concept.**

An atom's accepted atomicity assessment explains why splitting would lose a responsibility or introduce a non-independent fragment, and what contribution disappears if it is removed. Pure policies or contracts may only be executable as dependencies. A micro-skill has an entrypoint, typed inputs/outputs, required host capabilities, failure behavior and meaningful evaluation obligations; its dependency closure makes it usable. Bundling is many-to-many and does not merge atom identities. An entire source skill may be one bundle only if that responsibility/independence judgment actually holds, never as an import default.

### 3.2 Identity rules

Every immutable object reference is `(kind, logical_id, revision_digest)`. Existing `cmp:`, `skill:`, `wf:` IDs remain logical IDs where valid. CAS keys are full SHA-256 digests over canonical versioned payloads; index keys use the full immutable reference encoding, never sometimes an ID and sometimes a content hash. Labels/slugs/aliases are not identities.

Source atoms reference actual framework ID, commit, snapshot digest, file hash, byte intervals and derived line ranges. A canonical definition has `origin = derived`, the accepted derivation/judgment references, and all source witnesses; it cannot fabricate a source file such as `components/...`. Original source statements remain in sealed evidence and source atom records. Canonical executable bodies are authoritative only at their canonical definition references.

An equivalence class stores its immutable member set, shared applicability contract, class-consistency judgment, and selected exemplar/derived canonical definition. A class is a versioned analysis result, not a name bucket. Source member references are conserved even when executable meaning is deduplicated. Addition/removal of a member creates a new class result and invalidates claims whose scope included that set. No arbitrary “highest rank” promotion is allowed.

Component instances bind a definition reference to context, parameters and source obligations. Source realizations and Thread phases refer to instances/bundles, not independently rendered source paragraphs. Metis records, physical manifests, command projections and navigation entries cite those same references. `provenance.json` is deterministically derived from them, with many-to-many memberships and no reassignment of old atoms to a resumed source.

### 3.3 Conservation

Two ledgers answer different questions:

1. **Byte coverage:** Every included source byte belongs exactly once to a preserved source span, including normative text, formatting and support assets. Multiple semantic witnesses may point at a span; byte accounting counts it once. Excluded paths have immutable metadata and reasons and cannot include an unreviewed required skill/asset. The original archive stays intact.
2. **Meaning coverage:** Every normative obligation has accepted mappings to canonical instances, source-specific extensions, mode clauses, or an explicit unsupported/conflict disposition. A source file preserved as remainder is not automatically semantically covered. A whole-set coverage judgment reviews instructions, examples, exception rules, cross-references and support material, including prose outside `SKILL.md`.

Every original skill must have a complete realization. An unsupported required obligation prevents R04/R05; it cannot be excluded merely to make the run green. Every capability/practice has a universal-workflow disposition, but source-specific or out-of-domain practices need not execute on the universal default. Their exclusion is judged and retained in the catalog where valid.

## 4. Analysis process and external operations

The canonical entrypoint is proposed as `evolution-lab compose start --request <file>`. Its deterministic `continue` operation advances only while all prerequisites are accepted, then returns control with pending work. It never invokes a judge/runner. The full grammar and transition contracts are in [contracts.md](contracts.md).

```mermaid
flowchart TD
  A[Sealed inventories] --> B[Structural evidence and external atomization]
  B --> C[Atomicity, independence and coverage audit]
  C --> D[Complete relation scope and class consistency]
  D --> E[Accepted bundle, mode and source realization plans]
  E --> F[Compile shared bundles and all source views]
  F --> G[Source semantic and differential fidelity]
  G --> H[Whole universal workflow proposals]
  H --> I[Comparative trials and qualitative judging]
  I --> J[Accepted selection and Thread compilation]
  J --> K[Navigation projection and host pilot]
  K --> L[Complete claim-specific gates]
  L --> M[Seal generation and activate pointer]
```

Proposals/trials can be prepared early when their dependencies are known, but no stage accepts stale or unaccepted inputs. This graph describes analysis dependencies, not host scheduling.

### 4.1 Discovery and atomization

Use sealed ingestion and `discoverUnits`/`prepareEvidence` as structural foundations. Inventory all skill entrypoints, commands, repository-level rules, scripts, templates, references, binary assets and excluded paths. Associate shared support material with every consumer instead of assigning it to only one source unit. Parse syntax and physical links deterministically. A malformed declaration becomes a located error/pending repair, never permissive compatibility metadata.

The atomization request contains source evidence chunks with stable byte spans, discovered intent anchors and **labeled hints**. The external judge proposes atoms, categories, source obligations, applicability/context contracts, relationships, asset uses, and span-to-obligation mappings. Every semantic relationship cites an accepted judgment and source witnesses. Deterministic AST imports/links remain structural facts. Remove keyword dimension inference and all-compatible-pairs edges from accepted analysis; they may survive only as optional diagnostics.

Separate atomization and basis audit requests. The latter reviews atomicity, within-source redundancy, coverage and anchored bundle boundaries. Cross-source redundancy is expected and is recorded for S03 rather than making S02 impossible to complete. After factoring, a set-level audit verifies non-redundancy of the selected canonical definitions and independent residuals. Negative/uncertain items produce explicit re-decomposition obligations. Changed atoms require a new digest and invalidate their relation and composition descendants. An accepted audit means externally judged semantic adequacy plus deterministic scope integrity, not mathematical proof.

### 4.2 Complete relation scope

Define `U` as all accepted atom references in the incoming sources **and the pinned base generation**. Initially the scope covers all unordered distinct pairs in U, with directional fields for extension. Previously accepted cells may be reused only with exactly equal semantic inputs, applicability contracts, judge rubric/policy and accepted witness dependencies. Additions also need comparison with every retained base atom. Categories, names, lexical scores and differing dimensions never exclude pairs.

The deterministic work ledger enumerates a stable sorted triangular matrix, hashed in bounded pages. Atoms with differing category labels may still share meaning; a judgment can request recategorization and restart the affected scope. Pairs may be processed in any order. The default faithful algorithm judges every pair. A scalable optional block judgment can explicitly discharge an exact Cartesian subset as unrelated/non-overlapping under stated applicability, with all member references, rationale, uncertainty and source evidence. The validator expands its cell coverage and rejects overlaps/conflicting cell outcomes. A heuristic cluster cannot discharge a block.

Keep the five relations, with precise meaning:

- `IDENTICAL`: equivalent obligations/effects under a shared stated domain; eligibility for a common definition. Matching bytes only prove byte identity.
- `EXTENSION`: directional base-plus-delta composition, with a residual mapping and proof obligations that the common part is unchanged.
- `ALTERNATIVE_MODE`: a common invariant plus explicitly different valid clauses selected by typed conditions/parameters.
- `CONTRADICTION`: incompatible obligations in an overlapping context. Record the unsatisfied constraint and affected contexts; do not silently prune.
- `NOVEL`: pair-level unrelatedness; atom-level novelty is derived only after every relevant pair has a resolved disposition and the aggregation audit agrees.

Pair coverage is necessary but not sufficient. A separate set-level synthesis audit resolves many-to-one and many-to-many factoring, partial overlap, context-specific relations, and class consistency. An extension containing an additional independent responsibility is split and re-audited. An `IDENTICAL` A–B, B–C, contradictory A–C triangle cannot be unioned. Require complete within-class consistency and an explicit whole-class witness. If context separates the relations, split the applicability domain and bind each instance to that domain. Non-redundancy applies to the selected common definitions plus independent residuals, not repeated source memberships.

An aggregate disposition exists for **every** atom: shared member, extension delta, modal clause, source-only atom, or unresolved/isolated conflict. An atom may have context-scoped roles; overlaps need an accepted compatibility resolution. Quarantined material is physically and catalogically segregated. A source-only incompatible practice can remain available in an explicit source-emulation profile only if that profile obeys the run's hard execution invariants. Otherwise its realization is unsupported and full-corpus acceptance blocks. A source-fidelity requirement cannot authorize violation of host permissions or project invariants.

### 4.3 Accepted composition and actual common-core reuse

The external composition submission supplies:

- Canonical shared bodies or elected exemplars, each justified by accepted class/partial-overlap results.
- Executable bundle boundaries and invocation contracts, with semantic atoms used as dependencies rather than copied instruction bodies.
- Complete mode definitions: invariant clauses, parameter schemas, predicates, defaults, mode bodies, postconditions and prohibited combinations.
- For each source skill: its entrypoint, source aliases/arguments, ordered/branched instance recipe, exact mode bindings, source-specific deltas, asset closure and obligation coverage.
- Rich capability/task-fit contracts and runtime requirements for later workflow and catalog use.

Proteus compiles from this accepted plan. Both source facades invoke the **same immutable bundle reference and shared body** for common behavior. Local source adapters may supply approved parameter values, narration, ordering, and deltas; they cannot contain a second authoritative copy of that common operational body. Runtime load receipts record the resolved canonical definitions, mode and asset digests. A loader returns the canonical instructions with bindings and delta references; it never opens original `SKILL.md` to recover missing behavior.

Hermeticity means each asset path is local and checked, and every package dependency is an explicit immutable symbolic reference resolved by the generation loader. It does not mean concatenating the full transitive dependency text into every facade. Support assets may be localized as byte-identical CAS-backed copies; the compiler records the mapping and mode bits. Package-to-package dependencies use IDs, not `../` traversal. A standalone export includes the same immutable dependency closure with each definition stored once in that export.

Validate parameter typing, mode predicate applicability, required input/output contracts, all aliases/argument mappings, static and semantically identified links, executable permissions and full transitive assets. Unknown compatibility remains unknown and blocks a profile requiring it. Conditional modes require branch tests and a deterministic condition language; prose conditions cannot be executed by a hidden heuristic. A mode update rebuilds from the complete immutable plan; it never edits/removes a markdown section in place.

### 4.4 Reconstruction targets and evidence

Produce three clearly named outputs:

1. `source-archives/<source>/`: exact sealed snapshot restoration, verified byte hashes and file modes. Preserve the existing snapshot reconstructor as archival conservation; rename its misleading reconstruction mode.
2. `source-realizations/<source>/portable/`: every source skill facade and supporting macro-workflow using shared bundles plus source bindings. This is the mandatory cross-host executable fidelity target.
3. `source-realizations/<source>/native/`: compiled native source layout/adapters when a concrete baseline host requires them, using the same recipes and shared bundle loader. Native **execution semantics** are assessed separately from archive byte identity. New host discovery overlays are not generated absent a requirement.

For the acceptance corpus, all 53 skills require portable realization, semantic fidelity assessment and behavioral cases under the declared baseline host profile. Native execution coverage is required for any source behavior that portable projection would otherwise fail to represent; if unavailable, report the unmet source obligation and block full acceptance. Archive byte restoration never fills that gap. Generic native format support outside the corpus is a declared adapter capability, not a blanket promise.

Structural checks establish coverage, exact archive conservation, referential integrity, source membership and dependency closure. Per-skill external roundtrip judging reads the **compiled facade, expanded dependency closure, selected modes and source deltas** beside the original source; it cannot compare an archive copy to itself. Differential runs execute those actual realizations with original-framework baselines. Both tracks carry distinct claim IDs. Source bundles can remain incomplete proposals while judgments/runners are unavailable, with no promotion.

Required reuse oracles include deletion of a shared body (both realizations fail resolution), a shared-body mutation (both dependent fidelity receipts become stale), and a load trace proving the same reference was read from both sources. A static index membership assertion alone cannot pass.

## 5. Universal workflow synthesis and choice

### 5.1 Candidate generation

Moirai's input is the accepted capability/bundle set, source workflow constraints, source fidelity reports and the declared engineering task domain. It must not start with `STANDARD_MACRO_WORKFLOWS` or a preseeded expected Thread. An incumbent, when present, is one comparison candidate, not the template authority.

Prepare a whole-graph workflow request. The external judge proposes complete graphs with named entry, terminals, gates, typed conditions, required context, branches, bypasses and recovery. A proposal may add, remove, split, merge, reorder or replace phases and change transition topology. Each edit/contribution cites its source obligations and accepted capabilities. Entirely new glue instructions are derived definitions requiring the same semantic, contract and evaluation review; they are not invented by renderers.

Require a practice disposition table spanning both source inventories: retained, shared once, combined, conditional alternative, replaced, or excluded with domain-specific justification. Record what the source practice contributes, which hard constraints it satisfies, what cost/trade-off it brings, and the evidence still needed. A phase must explain cross-source contributions where it combines practices. Two disconnected source routes and an arbitrary source-priority ordering fail R06.

At least two materially different whole-graph candidates are required when there is a genuine composition choice; otherwise an explicit reviewed uniqueness/no-alternative rationale is required. Baselines A and B remain comparison subjects regardless. “Candidate proposal” means external runtime semantics generation, not a hand-authored route embedded into repository code for the pinned pair.

### 5.2 Validation and default

Deterministically validate every candidate before trial:

- References resolve to accepted capabilities with complete mode/asset closure; excluded conflicts cannot enter a canonical path.
- Every domain requirement and applicable gate has a declared reachable provider. Success paths reach an explicit terminal; source order and parameter constraints are conserved where claimed.
- Context availability is checked on **each feasible branch**, not the union of all predecessor outputs. Required inputs must come from task inputs, guaranteed earlier outputs, or a declared typed fallback/checkpoint.
- Branch predicates use a small total typed expression AST (field tests, equality, set membership, and/or/not); missing facts yield `unknown`, which cannot bypass a gate. Predicates with overlapping outcomes need declared precedence plus semantic approval; the default branch must be explicit.
- Review/validation gates remain applicable on unknown applicability. Recovery edges have explicit conditions, outputs and a bounded host checkpoint or progress obligation. Bundle dependencies form a DAG; workflow recovery cycles are separately validated and never mistaken for dependency cycles.
- All supported task profiles have a coherent default branch, or a concrete decision checkpoint. No synthetic context, undefined success terminal, hidden gate waiver or partial route is allowed.

Compile a Thread v3 from the accepted selection and whole-graph plan. Keep the v2 topology and navigation rules, adding condition ASTs, explicit terminal records, definition/instance/evidence references and mode bindings. A phase's single numeric rung is replaced by scoped claim evidence; provenance is a revision vector, not one source commit. Navigation is extended to interpret the new explicit fields deterministically.

The default is a **task-domain composition policy**, submitted and justified by the external judge against explicit hard constraints and measured results. It need not claim to dominate every alternative. If viable candidates are incomparable, retain named conditional alternatives and explain the default's trade-off. If no defensible default exists from the declared requirements, prepare a focused product decision request; do not select by source order, ID sorting, strictness keywords, or a fabricated scalar. The default task profile is routine repository engineering with shell, file and git access and host-owned permissions; delegation, isolated worktrees and native integrations are capability-dependent alternatives, never assumed available.

### 5.3 Comparative selection

Measure task correctness, fatal constraint violations, instruction/gate compliance, context/host compatibility, task adequacy, resource use and transition burden independently. Hard constraints filter first. Dominance requires no worse on all applicable declared dimensions and better on at least one, with adequate comparable evidence. Qualitative criteria use external rubric judgments bound to actual trial artifacts. Missing/inconclusive evidence is a pending selection obligation, not a zero score.

The existing 15% token hysteresis rule may be used only as a **local replacement stability policy** after the candidate has passed all applicable hard requirements and quality comparisons under the same trial conditions. A higher declared evidence rung never forces displacement. Exemplar selection is similarly claim/task-specific and cannot promote an unresolved member or lower-supported meaning. Neither rule constructs whole workflow topology.

For initial universal-workflow acceptance require zero hard violations, no established unacceptable regression against either applicable baseline under the preregistered profile, and at least one justified contribution from each source. A “better on both” claim additionally requires its own empirical/qualitative comparative support. A coherent validated composition may be accepted with explicit incomparable alternatives without advertising global superiority. If measured evidence contradicts a proposed combination, reject/revise it and rerun only its invalidated closure.

## 6. Evaluation and completion truth

### 6.1 Separate tracks

| Track | Subjects and methods | Required claims |
| --- | --- | --- |
| Conservation | Original snapshot vs restored archive | Exact included bytes/modes and exclusions; no semantic or execution claim |
| Fidelity A | Original A vs shared-core reconstruction A | All 38 skill obligations, semantic per-skill review, structural closure, matched host trials |
| Fidelity B | Original B vs shared-core reconstruction B | All 15 skill obligations, semantic per-skill review, structural closure, matched host trials |
| Universal quality | Each universal candidate vs original A and B on comparable tasks | Hard constraints, task quality and resource/interaction trade-offs; no trajectory imitation objective |
| Host pilot | Fresh host vs staged navigator and actual bundles | Discovery, CLI availability, step loading, result handoff, continuation/recovery, state ownership |

Retain ADR-0025 source-fidelity thresholds: fatal violations = 0, pass-rate delta ≥ -0.05, trajectory similarity ≥ 0.85, token ratio ≤ 1.15. Apply them to matched source-faithful tracks only, per declared skill/task stratum so aggregate performance cannot hide a failing skill. A baseline token count of zero makes ratio comparison inapplicable only with an explicit rationale and an alternative absolute measurement; it cannot become Infinity, NaN or an automatic pass. Genuine source behavior differences are not corrected by weakening the rubric after seeing results.

Universal workflow changes may intentionally alter trajectories. Its task/rubric thresholds are preregistered with task/domain scope and baseline applicability, while correctness and fatal constraints remain non-compensatory. An inapplicable baseline for a source-exclusive task is recorded before execution; shared engineering tasks must compare both. Improvement, source fidelity and structural correctness are separate claims even if they reuse raw measurements.

### 6.2 Receipt and gate rules

Every evaluation request fixes claim IDs, subject artifact closures, task/fixture/checker/rubric hashes, source revisions, runner/host/model configuration, iteration/seed plan and applicability. The host executes and submits raw traces, output artifacts, commands, environment, observed outcomes, timing/token measurements and failures. Separately, the external judge evaluates qualitative rubric items on those artifacts. Deterministic aggregation checks identities, duplicates, task coverage and numerical validity before calculating metrics.

Hash binding establishes integrity, not independent proof that a remote model ran. Receipts name the submitting host identity and trust policy; use locally inspectable process logs or approved host attestations. Unsupported self-reported execution remains unverified. The CLI never claims stronger authenticity than the configured evidence source provides. No provider-specific attestation service is required.

Gate outcomes are `passed`, `failed`, `unavailable`, `pending`, or `not_applicable`. Each records method (`structural`, `semantic_judgment`, `host_execution`), request/claim/artifact/rubric identity, evidence refs and evaluated assertions. `not_applicable` requires a policy-valid scoped reason; absence of a runner is `unavailable`. Required unknown/pending/unavailable/failed obligations block approval. Zero assertions cannot pass an applicable execution gate. Supplied failing runners continue to block as in P10.

Generated structural/frontmatter/link checks remain useful and explicitly structural. No `expect(true)` placeholder or test-file presence can satisfy a behavior claim. Meaningful behavioral cases assert visible task effects and forbidden outcomes, including a negative/mutation case that removes the claimed instruction/gate and changes the result. Suite quality is itself a scoped claim requiring evidence; mutation-test or benchmark ranks must cite actual matching methods.

Talos uses one versioned policy, shared by its barrier and public harness. Default bundle usability limits are 500 instruction lines and 30 KiB per entry file; supporting references may be larger when explicitly loaded. Exceeding a limit requests a reviewed split/reference plan and reruns coverage; truncation is forbidden. These limits do not establish semantic atomicity. Architecture checks run on any generated/executed code and on the compiler implementation as applicable; a pure prose profile can justify non-applicability for a code-specific check, while still requiring structural closure and host behavioral cases. Later `src/` changes always run this repository's `npm run test:arch`.

### 6.3 Corpus and falsifiers

Use three layers, all entering the public coordinator with empty candidate state:

1. A small known-ground-truth two-source corpus with paraphrased overlap, common operation, independent extensions, mode conflict, partial overlap requiring splitting, multi-source aliases, a support script, binary/template assets, a malformed declaration and a source-only practice. Ground truth is a test fixture, not the judge for production sources. Recorded external submissions exercise protocol determinism.
2. The full pinned 38+15 corpus. Start only with sealed snapshots, declared policy/task domain and baseline host configuration. No pre-authored micro-skills, equivalence answers, Thread or baseline-default route. Real external semantic work and host executions supply acceptance evidence. Every skill has positive and relevant negative cases, and every mode/conditional obligation is covered; case counts follow obligations, not a convenient fixed three-task suite.
3. A held-out overlapping synthetic or independently pinned third framework, plus a source-revision update. Prove the algorithm is not hardcoded to the pair, handles new and deleted skills/assets, retains prior memberships, and invalidates exactly the dependent closure. A non-overlapping corpus legitimately yields no shared classes and must report that; it cannot claim shared-core synthesis succeeded.

Freeze trial tasks and rubrics before candidate evaluation; separate development and held-out tasks. Pair seeds/configuration across subjects, retain failed/inconclusive trials, and report per-stratum counts and uncertainty. Repeated stochastic trials use a preregistered sequential stopping rule: accept only when the stated uncertainty bound resolves the threshold, otherwise gather the next declared batch or remain inconclusive. The default confidence level is 95%; no one successful agent run establishes statistical parity. Deterministic protocol tests use recorded receipts explicitly labeled replay, never new empirical executions.

Mandatory negative acceptance cases are enumerated in [the defect matrix](defect-coverage.md). Include missing cells below Top-K, 1/8 partial submission, duplicate incompatible judgments, foreign revision/source, stale task/rubric, transitivity contradiction, lost mode body, undeclared asset, archive fallback, missing runner, invented rung, copied Thread, phase addition, branch-local context failure, quarantine leakage, source deletion, failed activation, concurrent activation and stale host continuation.

### 6.4 Public status

All public surfaces render the same `CompletionReport`: stage/input/output references, R01–R09 obligation states, pending work IDs and exact blockers; `complete = all required obligations satisfied` and `activated` is separate. A command can successfully prepare work while the run is `awaiting_judgment`; JSON envelopes distinguish command success from synthesis completion. Display “generated”, “structurally checked”, “semantically accepted”, “behaviorally evaluated” and “active” only for their corresponding receipts. Remove `[verified]` based on test existence and constant architecture `PASS`.

Catalog eligibility still follows navigation's contract: a skill must pass **its applicable gates**; weak optional evidence does not automatically disqualify it. This does not waive mandatory full-synthesis fidelity/quality gates. A generation with unresolved mandatory evidence cannot masquerade as fully approved simply because one individual bundle is eligible.

## 7. Navigation and host handoff

Navigation consumes an accepted Thread and rich capability/contracts/evidence metadata; it never supplies missing upstream semantics. Preserve declared entry/transitions/bypasses, applicable/unknown gates, dependency kinds, branch-local context, Pareto comparison and shortlist behavior from the [navigation spec](../skill-navigation/spec.md). Source `ask-matt` and `wayfinder` retain their separate source identities and behavior; sharing their accepted atoms does not merge or replace those source skills.

Add a thin installed `evolution-lab nav` CLI seam to the existing command runner. It opens a pinned generation, validates task data, exposes catalog/show/load/recommend/route/next, and returns one instruction step after consuming a host-owned cursor/result envelope. Exact request/response schemas and commands are in [contracts.md §8](contracts.md#8-host-invocation-contract).

A fresh host discovers `.agents/skills/ariadne-navigator/SKILL.md`. Its generated instructions include command availability/version checks, a valid structured task example, generation pinning, path resolution, bundle loading, context checks, sample step results, error handling, and recommendation vs explicitly requested automatic mode. Task natural-language interpretation is host semantic work; the CLI accepts typed capability IDs and constraints, returning unknown IDs/clarification needs rather than matching arbitrary prose lexically.

No hidden execution occurs in `next`. The host reads returned instructions, obtains permissions, executes/inspects the step, stores its own cursor/results, and asks again. The continuation validates result identity and output pointer availability, follows only accepted transitions and returns a checkpoint on uncertainty or a required user decision. Host execution claims carry the host trust boundary; a boolean “done” is insufficient for a gate that needs artifact evidence. No task-progress file is persisted by Ariadne.

## 8. Generation, invalidation and activation

### 8.1 Generation closure and reproducibility

The accepted generation includes all source revision vectors and snapshot manifests, evidence scopes, accepted atom/class/composition/workflow results, realization recipes, canonical bundles/assets, restored archives, native/portable realizations, command/alias projections, trial/rubric/receipt references, attestations, Thread, catalog, Master Path, navigator, discovery projection and ownership manifest. Referenced immutable CAS objects may live outside the directory but are pinned and retained as part of its closure.

Use three acyclic identities: semantic/build input root, compiled artifact root, and approval/generation root. This avoids a generation hash containing files that themselves embed that same hash. Compiler outputs reference the input root and immutable object refs; the final manifest records output digests and attestations, excluding its own digest field. Discovery bootstrap resolves the manifest to obtain the final generation ID at load time. Operational timestamps, run UUIDs and duration logs stay outside deterministic payloads. Same accepted inputs, compiler/policy versions and receipt set produce byte-identical outputs and generation ID; a new stochastic trial is a different receipt/input set even if scores match.

### 8.2 Transitive invalidation

Every result lists all `depends_on` references and the scoped claim it supports. Maintain a derived reverse dependency index. A changed source span, applicability, accepted judgment, parameter schema, asset, compiler, rubric, evaluation task, trusted host configuration or approval policy marks affected descendants stale without rewriting the old generation. A complete relation scope also depends on the **atom-set root**, so adding a new atom invalidates whole-set completeness even when old pair cells remain reusable. Coverage and quality aggregates likewise depend on their complete member sets.

Changing only a navigation renderer invalidates projection/host-pilot/approval outputs, not unrelated accepted source semantics. Changing a shared definition invalidates both source realizations, their fidelity evidence, candidate workflow trials, selection and navigation. A new source commit always changes source revision identity; exact unchanged structural evidence may be reused, while semantic reuse requires an explicit immutable equivalence/rebinding witness covering context as well as bytes. Never relabel an old receipt to a new commit.

Runs pin the base generation and source vector. Concurrent runs may prepare independent candidates, but activation uses expected-active compare-and-swap under one writer lock. If another generation won, return `BASE_CHANGED`; explicit rebase prepares changed comparison obligations and invalidates dependent results. A stale submission cannot resurrect superseded results. Revocation of a trusted receipt marks dependent approval stale and blocks new host loads; it does not mutate an old immutable manifest. Explicit rollback can select a still-valid previous generation.

### 8.3 Atomic visibility

Selected mechanism: immutable `.harness-lab/generations/<generation-id>/` trees and **one** same-filesystem atomic replacement of `.harness-lab/active`, a symlink to the generation directory. Legacy canonical read paths (`substrate`, active provenance, active registry revision view) are fixed aliases through this pointer. Source registration configuration remains a separate input; activation changes only its derived active revision view. No registry write outside the pointer can partially claim assimilation.

For `.agents/skills` discovery, use a fixed root link through `active/discovery/skills`. Each generation's discovery tree contains generated bundles/facades/navigator and references to preserved unmanaged skill directories. During one-time quiescent migration, move existing unmanaged directories without changing their bytes into a stable unmanaged area, inventory original paths/modes/link targets, and include them as non-owned passthrough entries. Never overwrite, delete or absorb their semantics. Conflicting slugs stop preparation. Later unmanaged additions/edits use the unmanaged source area and a refreshed passthrough manifest; they are outside the semantic approval claim, and their namespace membership is pinned for activation conflict checks. Native host manifests are unchanged.

This discovery layout changes a path ownership convention and therefore needs the explicit amendment and migration pilot in [adr-amendments.md](adr-amendments.md). It cannot be silently replaced by sequential per-skill writes. If moving existing directories is unacceptable for a deployment, support an isolated target workspace with the same layout; report in-place activation unsupported until an equally coherent adapter is demonstrated.

An individual pathname lookup sees old or new pointer target. A host doing several file opens must resolve/pin the generation root once and read its immutable closure. Generic directory scanners cannot receive a multi-file snapshot guarantee from POSIX rename alone. Generated entry files carry the build-input identity and instruct the host to call `nav open`; a cached entry from an old generation resolves that exact retained generation or receives `STALE_GENERATION`, never silently mixes files. Concurrent/power-loss claims remain conditional on the filesystem capability pilot and fault-injection suite. Unsupported atomic rename/symlink/durability behavior blocks activation; no best-effort copy fallback.

### 8.4 Commit protocol and recovery

1. Build and verify the full candidate under an isolated staging root. Validate all required obligations and local drift, compiler versions, discovery passthrough membership and previous generation identity.
2. Materialize the immutable generation/CAS closure on the active filesystem; verify file hashes/modes and flush files/directories according to the tested filesystem contract. Create an activation intent recording expected old/new IDs, namespace manifest and verification root.
3. If Git recording is enabled, create the generation commit with plumbing and a dedicated index/ref; never refresh the user's index or create placeholder SHAs. Required Git failure occurs before visibility and blocks activation. Git is an audit reference, not a second active pointer or a transaction participant with the filesystem.
4. Under the activation lock, recheck expected pointer and drift/passthrough conflicts. Write and flush a temporary pointer, then atomically rename it over `active`. This rename is the sole visibility commit point. Flush its parent as supported. Readers pin the chosen root.
5. Append an audit receipt and finalize the intent. Failure after the commit point reports `active; audit_repair_pending`, not “rolled back” or “never activated”. Recovery derives truth from the pointer, generation manifest and intent and idempotently completes audit repair. No task queue is involved.

Before pointer replacement, failure leaves old active output bytes and pointer intact. After replacement, the complete new generation is active; a required rollback is a new guarded atomic pointer replacement to the verified previous generation. An interrupted rollback is resolved by the same commit-point rule. Keep prior generations and CAS roots for rollback and pinned readers; garbage collection requires no active/retained approval, run or exported pin references and is a separate explicit maintenance operation. Do not delete evidence on failure.

## 9. Migration and implementation order

Old state is **legacy-unverified**, never grandfathered approval. Preserve archives, source files, indices, provenance and v1 Thread unchanged in a migration backup with hashes. Reconcile the current 53 physical directories vs 38 index skills against both snapshot inventories; do not guess membership from current index attribution. Report the 39 historical provenance-link mismatches as legacy findings; recover new lineage from sealed sources and accepted mappings. Old semantic judgments are reusable only if they meet the complete new source/request/rubric binding contract; otherwise import as proposals.

Use these transition states: `inventoried → shadow-built → shadow-validated → cutover-ready → active → legacy-retired`. Any state can produce a blocking report; only active-pointer recovery/rollback changes visibility. During shadow operation, old output remains readable under explicit legacy status, and all new runs write the isolated generation root. There is no dual-writing of approved state.

Thread v1 import parses its known dialect into a proposal with missing entry, gate applicability, bypass, mode, provenance and terminal obligations listed. Thread v2 also needs v3 binding/condition/evidence review. An external workflow migration judgment may preserve justified topology; it must not infer entry from array order or insert arbitrary defaults. Reevaluate claims against actual new bundles and new whole-workflow trials before approval.

Implementation should proceed in dependency order:

1. Add IR v2 references, obligation/accepted-result/submission schemas, validators and deterministic serialization; negative protocol tests first at the public seam.
2. Route evidence/replay and assimilation through the coordinator; retire direct approved writes and heuristic semantic acceptance in digest/analyze/synthesize. Legacy commands still prepare proposals or invoke the coordinator explicitly.
3. Add complete comparison/set-level audits and accepted composition plans; compile common bundles and all source realizations with reuse/asset/mode oracles.
4. Add claim-bound host trial submission, source fidelity and whole-graph Moirai proposal/selection/Thread compilation. Replace gate/status truth contracts across both Talos paths.
5. Extend navigation to accepted rich inputs/Thread v3; implement installed CLI handoff and fresh-host pilot. Reuse existing route and reconciliation tests.
6. Implement immutable generation activation, offline namespace migration and fault/concurrency recovery suite. Shadow-build the pinned corpus and third-source update; cut over only after all required receipts.

Retire legacy writers only after every production caller, including daemon and direct SDK methods, routes through the new authority. Architecture tests must reject new direct writes/imports that bypass it. Do not keep “temporary” shortcuts that can activate old `NormalizedComponent` results. Preserve read-only legacy import and archive tools with accurate output labels.

## 10. Unresolved evidence and product decisions

There is no known product choice blocking implementation of this specification. The routine-engineering domain and host-owned execution boundary follow the request and accepted navigation decisions. No question is delegated to the user merely because a repository fact can be inspected.

| Open item | Exact resolution evidence / authority | Effect until resolved |
| --- | --- | --- |
| Actual common atoms, mode predicates and preserved source deltas | Complete external atomization, independence, relation and composition judgments on pinned evidence | No claimed shared core; analysis stays pending |
| Concrete whole-workflow default and worthwhile source combinations | Accepted proposals plus preregistered quality trials against both baselines | No generated default or superiority claim |
| Concrete baseline host/model availability for 53 skill trials | Host capability manifest and inspectable execution pilot with task/fixture/rubric bindings | Execution requests are unavailable; full corpus approval blocks |
| Statistically sufficient task counts for stochastic skills | Preregistered stratum-specific sequential plan, observed variability and 95% uncertainty bounds | Report inconclusive; never lower thresholds post hoc |
| In-place discovery link behavior and durability on target 9p/other filesystems | Same-filesystem symlink/rename/fsync probe, concurrent pinned reader and process/power-failure recovery tests | In-place activation unsupported; isolated workspace remains available |
| User-specific native overlay beyond source-baseline needs | A named host, actual discovery/permission contract and successful ADR-0018 pilot | No extra native manifest output |
| Incomparable candidate with no requirements-supported default | Focused host-delivered decision request presenting task/rubric evidence and trade-offs | Selection pending for that profile; other independent analysis continues |

These are future evidence obligations, not missing sections of the design. Adoption of the proposed ADR amendments is a review of explicit architectural changes. The present deliverable is complete when all D01–D25 dispositions, transitions, APIs, evaluation tracks and migration obligations are reviewable and internally consistent; only later implementation/acceptance closes the framework defect.
