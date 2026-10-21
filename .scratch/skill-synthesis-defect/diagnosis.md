# Cross-framework shared-core synthesis: defect diagnosis

Status: ready-for-agent
Type: defect
Baseline: `dfcf3a755afc5ad37ecf65ad9fe60c09c52be108`
Observed: 2026-10-21 UTC

## Purpose and reading order

Design a framework capability that can ingest overlapping skill frameworks, extract reusable shared micro-skills, reconstruct each source framework around that shared substrate, and generate one justified universal engineering path with a usable navigator.

This is a diagnosis and a handoff for a design session. It records current behavior, mechanisms, missing capabilities, and falsifiable acceptance obligations. It does not select a replacement architecture or claim that the requested synthesis has been completed.

1. Read this file for the requirement, causal hierarchy, competing explanations, and design obligations.
2. Read [module-gaps.md](module-gaps.md) when allocating responsibilities or designing function contracts. It maps D01–D25 to current symbols and missing capabilities.
3. Consult [evidence/probes.json](evidence/probes.json), [evidence/inventory.json](evidence/inventory.json), and [evidence/source-locations.json](evidence/source-locations.json) to reproduce or challenge findings.
4. Use [next-session-prompt.md](next-session-prompt.md) as the task for the next agent session.

## Defect statement

**D00:** The framework's public analysis, digestion, assimilation, synthesis, reconstruction, and navigation surfaces do not compose into a mandatory, evidence-bound shared-core synthesis process. A successful import, structurally valid package, or passing gate can occur without atomic semantic decomposition, complete cross-source adjudication, actual reuse in source reconstructions, or evidence-based construction of a universal path.

The user's request was for a reusable framework capability. Matt Pocock and Superpowers are its concrete acceptance corpus. Manually authoring a combined route for those two inputs would leave D00 open.

### Required behavior

| Requirement | Observable completion obligation |
| --- | --- |
| R01 Source scope | Pin both source revisions; inventory every source skill, command, support asset, and excluded item with reasons. |
| R02 Decomposition | Produce source-bound atomic components with explicit responsibilities, constraints, dependencies, and uncertainty. Category assignment alone does not establish atomicity or independence. |
| R03 Shared core | Account for the complete declared comparison scope. Reuse equivalent behavior once; preserve source-specific extensions and validated execution modes; keep unresolved contradictions visible. |
| R04 Source realizations | Rebuild every original source skill using shared atoms plus source-specific realization data. Shared dependencies must be real and inspectable. Preserve native source snapshots separately when byte identity is required. |
| R05 Fidelity | Verify source coverage, remainder conservation, dependency closure, and per-skill semantic fidelity. Record differential execution evidence separately from model judgments and syntax checks. |
| R06 Universal path | Derive one canonical main workflow from the accepted capabilities. Conditional modes, recovery transitions, and justified task-specific branches are permitted. The result must explain retained, combined, replaced, and excluded practices from both sources. |
| R07 Quality choice | Bind claims of superiority to a task/rubric, compared candidates, applicable hard requirements, and actual evidence. Missing evidence remains an unresolved obligation. |
| R08 Navigation | Generate discoverable `.agents/skills` bundles, a catalog, Master Path, and a navigator with a documented executable host handoff. |
| R09 Activation | Approve and activate mutually consistent source realizations, shared bundles, workflow, projections, indices, and evidence as one generation. Failure preserves the previous approved generation. |
| R10 Completion truth | Report which of R01–R09 are complete. Missing semantic judgments, unexecuted required checks, or absent source realizations prevent the overall completion claim. |

The desired main path can have conditional edges. It does not require running every source step for every task. It does require a common semantic substrate and one canonical workflow whose choices are traceable to both sources.

## Evidence and limits

Provenance labels in this report have specific meanings:

- **FACT:** inspected current source or an observed file/configuration value.
- **MEASURED:** a diagnostic probe executed against current `src/` modules through `tsx`.
- **DERIVED:** a conclusion from the cited facts and measurements.
- **UNKNOWN:** a design-significant question or behavior not established by this diagnosis.

Probe IDs P01–P12 and hypothesis IDs H01–H05 are local to this report. They are not claims that corresponding cards were persisted in `.ariadne/`.

The probes exercise public module functions using isolated temporary fixtures and inspect existing checkout artifacts. They do not execute either original framework through a real coding-agent host, establish the true semantic relation of every source component, or benchmark the universal path. No production source was changed in this diagnostic session.

### Corpus and checkout observations

| Observation | Receipt |
| --- | --- |
| Matt Pocock pinned revision `49dd158d1076134a641b33efb035946536778336`: sealed snapshot with 190 files and 38 `SKILL.md` files. | Snapshot manifest under `.harness-lab/snapshots/fmk:mattpocock-skills/`; inventory receipt. |
| Superpowers pinned revision `bb92a77741419a4ab5f06e711a283343f1ada0c3`: sealed snapshot with 238 files and 15 `SKILL.md` files. | Snapshot manifest under `.harness-lab/snapshots/fmk:obra-superpowers/`; inventory receipt. |
| The physical substrate contains 53 skill directories; the skill index contains 38, all attributed to Matt Pocock. The 15 Superpowers skills are unindexed. | P12. |
| The index contains 53 component records, zero equivalence classes, zero recorded deduplications, and no skill attributed to both sources. | P12. These counts alone do not prove semantic equivalence or its absence. |
| The saved older Canonical IR documents each describe one skill: 431/420 components and 21,869/34,929 relationships, respectively; both have zero workflow definitions and component instances. | `inventory.json`. These are historical outputs, not a rerun of current decomposition. |
| No saved decomposition/basis/core/roundtrip judgment JSON was found under the current `.harness-lab/evidence` tree. | Inventory scope is this tree; other locations or deleted history are UNKNOWN. |
| The current saved thread uses schema `1.0.0` and lacks `entry_phase_id`; current code requires `2.0.0`. | P12. |
| Master Path and `ariadne-navigator` output files are absent. | P12. |
| Central and physical provenance disagree on 39 indexed skill-component links. | `inventory.json`; counts links, not unique skills. |
| A 2026-10-17 hybrid manifest declares a 2,797,131-byte monolithic `SKILL.md`; none of its 54 declared output files currently exists at the manifest-relative paths. | `inventory.json`. The manifest is historical evidence, not a present executable output. |

### Tooling freshness

`graphify` found the relevant module neighborhood. Its graph was built at `6996fc32f9b8428bc2da24d525e1bbbd93ae676d`, contains 98,932 nodes, and has no navigation source nodes. Its broad query was truncated at the requested budget. It was used as an orientation aid; current source inspection and the probes support the findings below. Absence of an edge in that graph is not evidence of a missing current call.

The installed `ariadne` binary reported `0.2.0`; its `template diagnose --help` exposed only the older template grammar, while current source contains the newer operation. Global CLI behavior therefore does not establish current-checkout behavior. The reproduction script imports the checkout's TypeScript directly. The optional skill `diagnose-defects` was not found in the available skill roots or plugin cache; `ariadne-diagnose` supplied the diagnostic method.

### Existing canonical architecture branch

`ariadne report FRAME-modular-skills --format markdown` resolved the active graph to `.planning/ariadne/GRAPH.jsonl`. Its [report receipt](evidence/prior-frame-report.txt) contains this decision tree and one decision append:

```text
FRAME-modular-skills [ACTIVE, PROPOSED]
  supports -> CLM-anchored-semantic-clustering [accepted, PROPOSED]
  derived_from -> CLM-digestive-architecture [proposed, PROPOSED]
  supports -> CLM-modal-semantic-core [accepted, PROPOSED]
  satisfies -> DEC-digestive-substrate [locked, PROPOSED]
Change log: append DEC-digestive-substrate -> locked, referencing ADR-0033.
```

The [frame](../../.planning/ariadne/cards/FRAME-modular-skills.md) already requires decoupled atomic micro-skills, composite workflows, platform adapters, component/remainder preservation, and semantic independence. The [decision](../../.planning/ariadne/cards/DEC-digestive-substrate.md) records adoption of the full substrate architecture. These records establish prior architectural intent. Their `PROPOSED` provenance and absence of execution receipts do not prove delivery or justify an empirical quality claim. The next session should read this canonical branch rather than infer its authority from unrelated `.ariadne/cards` files.

## Actual architecture and the broken connections

```mermaid
flowchart TD
  S["Pinned source snapshots"] --> E["Evidence prepare / submit / continue"]
  E --> B["Basis audit and Core / Extensions judgments"]
  B --> R["Source snapshot reconstruction and roundtrip judgments"]
  S --> A["assimilate: one SKILL.md becomes one Policies component"]
  S --> D["digest: deterministic decomposition and direct mirror writes"]
  A --> P["Lexical partition and relation submission"]
  P --> M["Index updates and mode-label patching"]
  M --> T["Copy previous or create default Thread and commands"]
  T --> G["Talos barrier with optional execution runners"]
  G --> N["Navigation compiler and managed promotion"]
  I["Saved Canonical IR"] --> H["synthesize: recipe and heuristic arbitration"]
  H --> O["Hybrid portable package"]
  R -. "missing accepted-result bridge" .-> M
  B -. "missing shared realization compiler" .-> O
  C["Moirai replacement evaluator"] -. "no production invocation found" .-> T
```

**FACT:** These capabilities exist in separate modules. **DERIVED:** the missing requirement is a composed lifecycle with authoritative intermediate results and enforced completion obligations. Renaming a public command or exposing another renderer would not establish those connections.

### Architectural cause

Three paths treat different objects as the authoritative unit:

1. The evidence tool loop operates on source-bound semantic judgments and explicit completeness status.
2. `digest` projects a Canonical IR document into physical skills and a hash-deduplicated index directly.
3. `assimilate` constructs a smaller `NormalizedComponent` from each source skill's metadata, updates a different index view, patches files, and invokes downstream gates.

Their interfaces do not enforce a conserved mapping between source skills, accepted atoms, equivalence classes, executable bundles, source realizations, and workflow phases. `replay` connects much of the evidence path through source reconstruction, but it does not activate the shared physical substrate or synthesize a universal workflow. The assimilation coordinator does not invoke that semantic path.

## Causal hierarchy

```text
D00 Requested framework capability is absent
├─ A. Accepted semantics are not the mandatory input to assimilation
│  ├─ D01 Disconnected public pipelines and completion contracts
│  ├─ D02 Multiple representations lack a conserved realization mapping
│  ├─ D03 Whole-skill metadata is treated as an atomic component
│  ├─ D04 Deterministic extraction invents semantic classifications/edges
│  ├─ D05 Lexical candidate filtering silently excludes comparison scope
│  └─ D06 Judgment acceptance lacks full coverage and revision obligations
├─ B. Shared-core reuse is not compiled through both original frameworks
│  ├─ D07 Relations update records without complete physical transformations
│  ├─ D08 Modal synthesis is detached; update/render can discard behavior
│  ├─ D09 Source reconstruction copies snapshot bytes, proving a weaker property
│  ├─ D10 Hybrid synthesis collapses source skill ownership and uses heuristics
│  └─ D11 Dependencies, assets, and aliases are not reconstructed as one closure
├─ C. A universal path is not derived from evaluated capability candidates
│  ├─ D12 Re-weaving copies a template; replacement helper is unwired
│  ├─ D13 Moirai supports incumbent replacement, not whole-path construction
│  └─ D14 Candidate quality has no enforced comparative evidence producer
├─ D. Missing evidence can become successful verification
│  ├─ D15 Generated verification scaffolds contain tautologies
│  ├─ D16 Talos absent-runner defaults pass execution/architecture gates
│  ├─ D17 Provenance and evidence ranks are asserted without binding receipts
│  └─ D18 Tests preseed the output that synthesis should have produced
└─ E. Publication and user-facing completion conceal upstream incompleteness
   ├─ D19 Resume/index/mirror conservation is incomplete
   ├─ D20 Legacy state/schema migration blocks current projections
   ├─ D21 Navigation consumes a Thread; it does not create its semantics
   ├─ D22 Navigator names API calls without a complete host execution recipe
   ├─ D23 Status and success signals conflate different verification levels
   ├─ D24 Atomicity/invalidation are not uniform across all public writers
   └─ D25 Published specifications and terminology are not reconciled
```

See [module-gaps.md](module-gaps.md) for every leaf's source location, existing implementation, missing function-level responsibility, evidence, and design impact.

### Trigger-to-effect chain

1. **Trigger:** ingest two frameworks with overlapping intentions, different names, and source-specific constraints.
2. **Information reduction:** `extractMicroSkills` represents a whole skill using its name, description, tools, and compatibility. Body rules, source-level variation, workflow edges, and verification meaning are absent from the comparison atom (D03).
3. **Coverage reduction:** deterministic hash matches bypass review; lexical thresholds and top-K restrict the cross-source scope, including automatic novelty decisions (D05).
4. **Premature continuation:** a nonempty partial submission is sufficient to return an updated index; the coordinator advances to `RE_WEAVING` without a completion check (D06).
5. **Incomplete realization:** relation records are not transformed into a shared bundle plus both source realizations. `ensureStagingArtifacts` preserves or creates default workflow/projection files (D07–D13).
6. **Weak verification:** generated tautologies and optional runner fallbacks allow a passing attestation without the required execution evidence (D15–D17).
7. **Downstream publication:** navigation projects the supplied approved-looking set. Successful projection cannot establish that omitted semantic work happened (D21–D23).
8. **Observed outcome:** imported source skills and separate source routes are presented as the answer; the common substrate and justified universal route remain absent (D00).

This chain follows current code and focused probes. The exact command history that produced all old `.harness-lab` files was not recovered, so their individual historical causation is not asserted.

## Differential diagnosis

| Hypothesis | Discriminating prediction and executable falsifier | Result |
| --- | --- | --- |
| H01: Only the previous agent chose the wrong command. | Reject if advertised commands bypass essential stages or yield trusted results with incomplete evidence. Run P01–P09 and inspect production call sites in `source-locations.json`. | **Rejected as a sufficient explanation.** Agent reporting was also wrong, but current code has independent gaps. |
| H02: Stage integration and completion contracts are incomplete. | Reject if assimilation consumes accepted decomposition/basis/core results, compiles source realizations, invokes path synthesis, and enforces complete receipts. Search current `src/` call sites; run P03–P09/P11. | **Supported by FACT/MEASURED premises.** This is the principal architectural cause. |
| H03: The two source approaches are intrinsically impossible to unify. | This would require a complete semantic comparison identifying irreconcilable requirements that block the task under every permitted mode. Look for accepted core/extension/conflict and per-source fidelity receipts. | **UNKNOWN and unnecessary to explain the failure.** The current paths do not establish that comparison. |
| H04: Only the old thread schema prevents the result. | Updating a temporary copy to v2 should make all semantic and reconstruction obligations complete if this were sufficient. P01–P09 use current modules independently of the saved v1 thread. | **Rejected as a sufficient explanation.** P12 establishes a separate immediate migration blocker. |
| H05: Only corrupted or stale saved artifacts cause the failure. | Fresh temporary fixtures should satisfy the claimed guarantees if old state were the sole cause. P01–P11 avoid the saved substrate. | **Rejected as a sufficient explanation.** Old-state defects remain relevant to migration. |

## Diagnostic reproductions

From the repository root:

```sh
rtk proxy node --import tsx .scratch/skill-synthesis-defect/diagnostics/reproduce.mjs --out .scratch/skill-synthesis-defect/evidence/probes.json
```

Exit `1` means at least one defect signal was observed. A loader/runtime exception is a failed reproduction and must not be reported as the same result. The script writes fixtures under the OS temporary directory and removes them. `--out` writes the diagnostic receipt explicitly requested by the command.

| Probe | Measured result | Meaning |
| --- | --- | --- |
| P01 | Low-overlap input classified as novel; zero exposed pairs. | Semantic review can be skipped by lexical filtering. The probe itself does not judge semantic equivalence. |
| P02 | 8 same-dimension candidates reduced to 5 pairs. | Remaining declared comparison scope is omitted by default. |
| P03 | 1 submitted verdict accepted for an 8-pair request. | No completeness barrier in the application function. |
| P04 | One pair simultaneously creates an equivalence class and quarantine entry. | Duplicate incompatible verdicts are accepted. |
| P05 | An unrelated submitted source identity is accepted. | Request/submission source binding is missing. |
| P06 | A lower declared-rank atom is explicitly promoted; its class member/exemplar is absent from component records. | Selection and referential integrity are not conserved. |
| P07 | An existing mode instruction disappears during rerender. | The current modal update pattern can lose behavior. |
| P08 | All four Talos gates pass with a throwing unexecuted test, unresolved dependency, missing phase skills, and execution flags enabled. Reported thread rung is 9. | Gate truth is weaker than its name and attestation imply. |
| P09 | Catalog admits the skill attested by P08. | False evidence can propagate. The complete navigation compiler separately checks missing references. |
| P10 | Injected failing test and architecture runners are called and block the gate. | Counterevidence: runner handling works when supplied; the missing-runner policy/integration is defective. |
| P11 | Introducing an absent phase returns `PHASE_NOT_FOUND`. | Existing Moirai API is a replacement operation, not whole-path synthesis. |
| P12 | Unindexed skills, invalid saved thread schema, and missing navigation outputs. | Current checkout inconsistency and immediate projection blocker. |

The receipt records 10 defect signals across 12 scenarios; this is not a count of independent root causes. Several probes measure consequences of the same architectural cause.

## Existing capabilities worth preserving

- Sealed source ingestion and verified reads already provide useful immutable input boundaries.
- The evidence `prepare/submit/continue`, basis audit, and core classification paths already model revision-bound external judgments and unresolved scope. Their validators are stronger than assimilation's relation submission schema.
- `roundtrip-*` has explicit per-source skill judgment coverage. Its source-snapshot path must be extended or complemented to prove shared-core realization fidelity.
- `DifferentialBehavioralOracle` compares host-supplied traces. `eval` refuses empirical claims without an injected runner unless a surrogate is explicitly requested and labeled. Talos should have equally explicit evidence semantics.
- Navigation already checks dependencies and phase skill references at compilation, validates route contracts, protects managed output drift, and supports rollback. These downstream checks remain valuable after upstream synthesis is corrected.
- Managed-generation promotion has a stronger transaction boundary than legacy `digest`/promotion paths. Expand a coherent authority boundary rather than assuming every writer has the same guarantees.

## Design obligations for the next session

The next specification must allocate an owner and an accepted-result contract for every transition below:

```text
source revisions and complete discovery scope
  -> accepted semantic atoms and independence/coverage audit
  -> shared canonical core, source extensions, modes, and unresolved conflicts
  -> executable shared bundles and per-source realization recipes
  -> original-native and portable-source projections with fidelity receipts
  -> universal workflow candidates and comparative evaluation
  -> selected canonical Thread with evidence-backed decisions
  -> catalog, Master Path, navigator, and host handoff
  -> atomic activation, freshness, invalidation, and replay
```

For each arrow, specify input identity, required evidence, output identity, completeness, resumability, rejection conditions, and invalidation when a source atom or judgment changes. An internally consistent output manifest is insufficient if its upstream obligations remain unverified.

### Decisions still requiring design

1. Define the relationship between semantic component atoms and independently executable micro-skill bundles. A sentence fragment need not be a runnable skill; a complete source workflow must not be assumed atomic.
2. Choose one authoritative representation and explicit projections/adapters for existing IR, substrate records, source realizations, and Thread. Account for existing schemas instead of inventing a parallel unowned graph.
3. Define whether source reconstruction promises byte identity, behavioral fidelity, or both in separate outputs. Show actual shared-core reuse in the portable/executable source views.
4. Specify external semantic judgment operations for decomposition, non-redundancy, relation classification, modal realization, path proposals, and qualitative evaluation. Keep providers and agent execution with the host.
5. Specify complete comparison coverage with scalable chunking. Diagnostic ranking may order work; semantic exclusions need explicit justified scope accounting.
6. Define candidate generation for a whole workflow: phase addition/removal/combination, modes, bypasses, gates, terminal conditions, context availability, and recovery. Incumbent displacement is only one sub-operation.
7. Define what “best from both” means on explicit tasks and hard requirements. Retain unresolved trade-offs where evidence cannot identify a winner; preserve a coherent default route.
8. Define runner availability, evidence authenticity/binding, partial results, and block/unknown states. Evidence names and numerical ranks cannot substitute for executed methods.
9. Define atomic generation identity across all contributing source revisions and judgments, including source-specific reconstructions. Plan migration from inconsistent v1 state and every legacy writer.
10. Define the host's concrete way to call navigation APIs from generated skills. Keep `.agents/skills` as the discovery surface; native host manifests require a separate concrete requirement.

## Acceptance strategy

| Layer | Required positive case | Required falsifying case |
| --- | --- | --- |
| Semantic scope | Overlapping capabilities with different names are considered; every component has a disposition. | Paraphrases, zero lexical overlap, and candidates below top-K cannot silently become novel or disappear. |
| Shared realization | Both source projections depend on the same accepted core identity while preserving their extensions/modes. | Deleting or changing a referenced core atom invalidates dependent projections; copying intact originals cannot satisfy this assertion. |
| Source fidelity | All 38 + 15 skills in the pinned corpus are accounted for and reconstructed with explicit receipts. | Missing source behavior, contradictory merged policies, broken assets, or unresolved required context fails acceptance. |
| Universal workflow | One canonical Thread covers the task family, with source contribution and selection rationale per phase. | A copied default Thread, arbitrary source priority, or two disconnected source routes fails the synthesis contract. |
| Evidence | Real host-supplied executions and separate model judgments use fixed task/rubric identities. | Missing runner, tautological check, unsupported rung, stale receipt, or incomplete judgment batch prevents overall approval. |
| Navigation | A fresh host can discover bundles, inspect provenance, request a route, and follow one next step through the documented seam. | Unreachable API instructions, missing dependencies, stale catalog, or an invalid Thread fails. |
| Lifecycle | Repeated identical inputs converge; source/judgment changes invalidate the exact dependent closure. | Inject failure at each stage/promotion boundary; the last approved generation remains usable. |
| Integration | The real pinned two-framework corpus passes the complete process in an isolated output root. | Pre-seeding the expected Thread or substituting hand-authored micro-skills does not count as synthesis acceptance. |

Use three related evaluation tracks: source A vs reconstructed A, source B vs reconstructed B, and universal candidate vs both baselines. Fidelity and quality improvement are different claims and need different criteria. The existing source-fidelity oracle's trajectory constraint may be appropriate for source reconstruction while rejecting intentional improvements in a universal workflow; select its use explicitly.

## Architectural boundaries and follow-up scope

Preserve [ADR-0017](../../docs/adr/0017-epistemic-graph-as-sole-public-interface.md), [ADR-0018](../../docs/adr/0018-epistemic-focus-and-host-owned-operations.md), [ADR-0025](../../docs/adr/0025-dual-target-reconstruction-and-differential-fidelity-oracles.md), [ADR-0031](../../docs/adr/0031-external-agent-controlled-llm-semantic-judgment.md), [ADR-0032](../../docs/adr/0032-semantic-independence-of-canonical-components.md), and [ADR-0033](../../docs/adr/0033-epistemic-skill-digestion-and-synthesis-substrate.md). Any proposed change to those contracts must be explicit and justified.

The host owns task execution, agent loops, sessions, permissions, scheduling, and model/provider choice. Evolution Lab may persist analysis stages, accepted judgments, synthesis plans, and evaluation receipts without becoming that host runtime. External model judgments enter through deterministic prepare/judge/submit operations. No lexical similarity score becomes semantic authority.

This diagnosis authorizes design work through the next-session prompt. Implementation planning follows the resulting design. Current source references and receipts must be checked for drift at the start of that session. The old artifacts must not be silently rewritten into apparent passing evidence.
