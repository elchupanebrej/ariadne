# Function-level defect map

Parent defect: [D00 diagnosis](diagnosis.md)
Baseline: `dfcf3a755afc5ad37ecf65ad9fe60c09c52be108`

Each entry distinguishes the current implementation from a missing responsibility. Capability names in italics describe design obligations; they are not existing exported functions or prescribed future API names. Source hashes and symbol locations are recorded in [source-locations.json](evidence/source-locations.json).

## A. Semantic authority and stage integration

### D01 — Public pipelines have separate completion contracts

- **Current functions:** [`runMetisDigest`](../../src/cli/commands/metis.ts), [`runAssimilateCommand`](../../src/evolution-lab/cli/assimilate.ts), [`runReplayCommand`](../../src/evolution-lab/cli/replay.ts), [`runSynthesizeCommand`](../../src/evolution-lab/cli/synthesize.ts).
- **FACT:** `digest` goes directly from local directory/IR to `MetisSubstrateEngine.digestDocument`; `assimilate` uses its own extractor and relation adjudication; `replay` connects evidence, optional basis audits, core classification, source reconstruction, and roundtrip judgments; `synthesize` runs a recipe over saved IR. These paths do not converge on an accepted aggregate result that requires all user-level outputs.
- **Missing capability:** *A resumable analysis/synthesis coordinator with a stage manifest and an explicit completion predicate spanning R01–R10.* It must expose the next required semantic/evaluation operation to the host and reject skipped prerequisites. Stage persistence is analysis state under ADR-0018, not a host agent loop.
- **Consequence:** Choosing a successful command can complete only a subset while its name suggests the whole process. The next design must name the canonical entrypoint and classify the remaining entrypoints as lower-level operations or adapters.
- **Falsifier:** Trace one current public path that requires complete accepted atoms, common core, both source realizations, path evaluation, navigation, and activation. Current static call-site inspection does not find it.

### D02 — Representations have no conserved source-to-shared realization mapping

- **Current types:** [`CanonicalIRDocument` and `ComponentDefinition`](../../src/evolution-lab/metamodel/schema.ts), [`NormalizedComponent`](../../src/evolution-lab/substrate/diff-schema.ts), [`MetisSubstrateIndex`](../../src/evolution-lab/substrate/schema.ts), [`MasterThreadManifest`](../../src/evolution-lab/reconstruction/moirai-schema.ts).
- **FACT:** IR stores source-bound components, relationships, skills, instances, workflows, and remainders. Assimilation's normalized record permits a much smaller atom with optional provenance. The substrate index stores different records, while source realization recipes and accepted-stage receipt references are not mandatory fields. `digestDocument` keys components by content hash; assimilation update paths also key them by component ID. The schema does not enforce one key-to-record identity convention.
- **Missing capability:** *Identity-preserving transformations between source skills, semantic atoms, shared exemplars, executable bundles, source-specific realizations, and workflow phases.* Define which object is authoritative, how many-to-many memberships and parameters are represented, and how every projection proves its dependency closure.
- **Consequence:** Common-class membership alone cannot reconstruct both original behaviors or propagate a shared-core change correctly. This is a representation/authority problem above individual renderers.
- **Qualification:** Existing `component_ids` arrays and IR instances are useful building blocks. Their presence does not establish the missing transformation contract.

### D03 — Whole skills are represented by metadata-only comparison atoms

- **Current function:** [`extractMicroSkills`, assimilate.ts:714](../../src/evolution-lab/cli/assimilate.ts#L714).
- **FACT:** One discovered `SKILL.md` yields one `NormalizedComponent` with `dimension: "Policies"`; its `normative_statement` is the skill description or name. Its comparison attributes contain tools and compatibility. It does not semantically atomize the body, extract source obligations, classify B1–B9 meaning, or construct workflow/context contracts from prose. A parsing exception silently substitutes default metadata. Every extracted component is labeled `TESTED` before tests run.
- **Missing capability:** *Prepare/submit/validate accepted semantic decomposition over the complete source evidence, then assemble executable bundles from the accepted atoms.* This should reuse the existing evidence loop where appropriate.
- **Consequence:** Body differences can change behavior while leaving the comparison hash identical. The newer raw body can still be copied to disk; the defect is that semantic review can be bypassed, not necessarily that all byte updates are discarded.
- **Evidence:** Current source at :745–770 and `computeCanonicalAstHash` in `diff-engine.ts:51`. Classifying an entire multi-phase source skill as one atom cannot fulfill R02.

### D04 — Structural extraction is promoted into semantic relationships

- **Current functions:** [`analyzeSnapshotFiles`, decomposition.ts:104](../../src/evolution-lab/extraction/decomposition.ts#L104), `inferDimension`:510, `createRelationships`:560; [`digestSource`, substrate/engine.ts:277](../../src/evolution-lab/substrate/engine.ts#L277).
- **FACT:** `inferDimension` assigns categories from keywords. `createRelationships` links every dimension-compatible pair: for example, every workflow invokes every operation, without source-specific evidence of that invocation. `digestSource` immediately sends that document to `digestDocument`. These are distinct from the accepted external judgment path. The legacy `analyze --enable-llm` callback route also remains in [`cli/analyze.ts`](../../src/evolution-lab/cli/analyze.ts), alongside the ADR-0031 tool loop.
- **Missing capability:** *Separate structural evidence/proposals from accepted semantic atoms and relationships; require explicit semantic ownership and source-bound acceptance before shared-core use.* Define the status or retirement of the legacy callback path.
- **Consequence:** Dense inferred graphs can manufacture coupling and undermine anchored decomposition. The older IR's high edge counts are consistent with this mechanism; no performance benchmark or complete historical causation is claimed here.
- **Contract:** ADR-0031 permits structural parsing and diagnostic hints; it does not authorize keyword meaning, dimension compatibility, or an internal model callback to become unreviewed semantic authority.

### D05 — Lexical filtering becomes semantic scope exclusion

- **Current function:** [`partitionCandidateBatch`, diff-engine.ts:163](../../src/evolution-lab/substrate/diff-engine.ts#L163).
- **FACT:** It computes token-overlap scores, adds an exact-anchor boost, drops candidates below `similarityThreshold` (default 0.15), and keeps only `topK` (default 5). No candidates above the threshold produces a `novelComponents` classification without external judgment. Exact hash matches bypass review, including cross-source matches.
- **Missing capability:** *Complete declared comparison accounting with resumable chunks and explicit externally justified exclusions.* Rankings can schedule or order comparisons. Hash reuse needs a content and same-source/revision contract strong enough to support the exact claim being reused.
- **MEASURED:** P01 omits the comparison entirely; P02 exposes only 5 of 8 same-dimension candidates.
- **Consequence:** Overlap expressed through different vocabulary can be missed, and equivalent capabilities remain duplicated. Simply lowering the threshold or increasing top-K does not establish completeness.

### D06 — Adjudication application has no batch completeness or strong source binding

- **Current functions/types:** [`applyJudgmentSubmission`, diff-engine.ts:285](../../src/evolution-lab/substrate/diff-engine.ts#L285), [`JudgmentSubmissionSchema`](../../src/evolution-lab/substrate/diff-schema.ts), [`executeResumptionFlow`, assimilate.ts:485](../../src/evolution-lab/cli/assimilate.ts#L485).
- **FACT:** Application verifies batch ID and referenced pair existence. It does not require every requested pair to be judged, reject duplicate incompatible pair judgments, match submission framework to the request, or require a revision/evidence digest, uncertainty, rubric version, and source evidence references. Resumption advances immediately after application. Name-based equivalence-class lookup and anchor-derived class IDs can also group records without an explicit class-identity decision.
- **Missing capability:** *Validate and accumulate complete, revision-bound dispositions, reject duplicates/conflicts, expose unresolved work, and allow continuation only after the declared scope is resolved.* Resolve per-atom aggregate outcomes when comparisons against several incumbents differ.
- **MEASURED:** P03 accepts 1/8 verdicts; P04 accepts both `IDENTICAL` and `CONTRADICTION` for one pair; P05 accepts an unrelated source identity.
- **Reusable precedent:** [`validateBasisAudit`](../../src/evolution-lab/evidence/basis-audit.ts) and [`validateCoreClassification`](../../src/evolution-lab/evidence/core-classification.ts) already check stronger source/revision/reference contracts. Integrate or reconcile them rather than copying the weaker schema.

## B. Shared reuse and source reconstruction

### D07 — Relation records do not drive complete physical transformations

- **Current functions:** `applyJudgmentSubmission`, [`applyJudgmentsToStagedSkills`, assimilate.ts:947](../../src/evolution-lab/cli/assimilate.ts#L947), [`compileAndStageAssimilationNavigation`, :1118](../../src/evolution-lab/cli/assimilate.ts#L1118).
- **FACT:** `IDENTICAL` records a class and may change its exemplar without registering the incoming member in the component table or recompiling a shared physical bundle. `EXTENSION` creates a component record. `CONTRADICTION` adds quarantine metadata without removing or isolating the incoming staged source skill. The physical patch function handles only `ALTERNATIVE_MODE`, adding mode labels to source files. Later catalog construction reads every staged skill directory.
- **Missing capability:** *Compile every accepted relation into a consistent shared bundle/source-realization/alias/quarantine transformation with referential integrity.* The accepted semantic result must drive both the index and the physical outputs.
- **MEASURED:** P06 creates an unresolved exemplar/member reference and permits explicit promotion of a lower declared rank. **DERIVED:** metadata-only quarantine can leave the imported physical behavior eligible for later cataloging; a full CLI quarantine-contamination run was not performed here.
- **Consequence:** Index deduplication, if present, would still not prove actual shared-core reuse or safe source emulation.

### D08 — Modal synthesis is detached and a modal update can erase instructions

- **Current functions:** [`synthesizeModalSemanticCore`, chimera.ts:370](../../src/evolution-lab/synthesis/chimera.ts#L370), `renderModalSkillMarkdown`:262, `isEquivalentComponent`:721; `applyJudgmentsToStagedSkills`.
- **FACT:** The assimilation path calls the renderer but not the modal-core synthesis function. In the standalone synthesis helper, source intent matching uses normalized names/substrings, policies are assigned to modes by words such as `fast`, `strict`, or `review`, and same-normalized-name components are treated as equivalent. The helper emits content while its judgment request remains `pending_agent_review`. There is no acceptance bridge from that request into assimilation.
- **FACT:** The renderer strips the entire previous `## Execution Modes` section. The update caller passes the existing body and no `modeBlocks`, so previous mode-specific instructions can disappear.
- **Missing capability:** *Accept an externally judged shared-core/mode realization plan, validate preservation of constraints and mode bodies, and compile only accepted realizations.* Keep proposal output distinguishable from approved output.
- **MEASURED:** P07 loses an existing mode-body sentinel. Wiring the current helper directly into assimilation would also import its unreviewed semantic heuristics.

### D09 — Source snapshot reconstruction proves conservation, not shared-core realization

- **Current functions:** [`reconstructFrameworkFromCoreAndExtensions`, snapshot-reconstruction.ts:114](../../src/evolution-lab/reconstruction/snapshot-reconstruction.ts#L114), [`runReconstructSnapshotsCommand`](../../src/evolution-lab/cli/reconstruct-snapshots.ts), [`roundtrip-*`](../../src/evolution-lab/cli/roundtrip-judgment.ts).
- **FACT:** The reconstructor validates component/core/extension coverage and provenance, then writes each original snapshot file's `bytes` directly (:285–325). Core membership is associated with file records; the emitted bytes do not come from a reusable common-core realization compiler. Its manifest correctly declares `semantic_equivalence_claimed: false`.
- **Missing capability:** *Compile each original executable/portable skill from accepted shared atoms, source-specific extensions/modes, and source realization data; verify semantic and behavioral fidelity of that assembly.* Preserve the existing source archival reconstruction as a separately named guarantee.
- **Consequence:** A byte-identical restored archive cannot prove the user's desired factoring. A shared-atom deletion/invalidation probe must break the dependent source projections, and the fidelity evaluation must inspect those actual projections.
- **Qualification:** Existing semantic roundtrip judgments are useful. Comparing copied originals to originals does not establish that a shared representation can generate the same behavior.

### D10 — Hybrid synthesis collapses source ownership and arbitrates semantically by heuristics

- **Current functions:** [`synthesizeHybridHarness`, synthesis/engine.ts:321](../../src/evolution-lab/synthesis/engine.ts#L321), `detectPolicyConflicts`:215, `reconcilePolicies`:53; [`PortableSkillsReconstructor`, reconstructors.ts:131](../../src/evolution-lab/reconstruction/reconstructors.ts#L131).
- **FACT:** The engine maps each source skill to one `hybrid` skill ID, creates synthetic provenance under `components/<namespace>/...`, detects conflicts from keyword/polarity/domain heuristics, and applies priority/conservatism/union rules. The portable reconstructor's fallback can split a generic skill only when it can recover skill slugs from source paths. Synthetic `components/...` provenance does not retain those `skills/...` anchors. Rendering source-scoped behaviors in a union does not itself build an evidence-selected universal path.
- **Missing capability:** *An accepted semantic composition plan preserving capability ownership, shared references, source realization recipes, explicit mode predicates, and modular output boundaries.* Deterministic recipe application may execute an accepted plan; semantic detection/selection must follow ADR-0031.
- **Evidence:** Current source; older hybrid manifest records the monolith symptom. Current full-size synthesis was not rerun, and that historical manifest's declared bodies are absent.
- **Consequence:** Combining component lists and resolving text collisions cannot fulfill R03–R07.

### D11 — Dependencies, support assets, aliases, and source contracts are not compiled as one closure

- **Current functions:** `extractMicroSkills`, [`stageMicroSkills`, assimilate.ts:898](../../src/evolution-lab/cli/assimilate.ts#L898), [`rewriteAstNamespace` / hermetic validation](../../src/evolution-lab/substrate/manifest-parser.ts), [`Proteus dispatcher`](../../src/evolution-lab/reconstruction/proteus-dispatcher.ts).
- **FACT:** Staging copies skill markdown and discovered tests; it does not copy the complete referenced scripts/templates/support tree from the source map. Namespace rewriting returns aliases that the extractor discards. Source prose is not converted into declared dependency/context contracts. Metadata parsing failure and compatibility sanitization can replace unsupported declarations with permissive defaults. Talos's barrier parses manifests but does not invoke the full physical hermetic-bundle validator.
- **Missing capability:** *Resolve declared and semantically identified dependencies/assets into hermetic bundles, retain original aliases, validate context/mode bindings, and compile source facades from accepted mappings.* Unknown runtime compatibility must remain unknown or be rejected under the selected contract.
- **Consequence:** Prose links can dangle after import, and source commands cannot reliably route through common atoms. The navigation compiler catches missing explicitly declared support files; undeclared dependencies can remain invisible.

## C. Universal path construction and comparative quality

### D12 — The assimilation re-weaving stage does not invoke path synthesis

- **Current functions:** [`ensureStagingArtifacts`, assimilate.ts:1009](../../src/evolution-lab/cli/assimilate.ts#L1009), `executeFastPathFlow`:298, `executeResumptionFlow`:485, [`createDefaultMasterThreadManifest`](../../src/evolution-lab/reconstruction/moirai-schema.ts), [`STANDARD_MACRO_WORKFLOWS`](../../src/evolution-lab/reconstruction/workflows.ts).
- **FACT:** The stage copies the previous Thread and command table or creates defaults. It does not derive a new Thread from accepted source capabilities or invoke `reweaveMasterThread`. Current `src/` search finds that helper's definition but no production call. Macro-workflow emission also starts from predefined workflow definitions.
- **Missing capability:** *Prepare candidate workflow proposals, accept source-bound semantic choices, evaluate them, and compile a complete canonical Thread and corresponding command projections.* A bootstrap default needs an explicit unvalidated/bootstrap status.
- **Consequence:** New source practices cannot influence the canonical route merely by passing the current `RE_WEAVING` state.

### D13 — Moirai implements incumbent replacement, not whole-workflow synthesis

- **Current functions:** [`reweaveMasterThread`, moirai-engine.ts:312](../../src/evolution-lab/reconstruction/moirai-engine.ts#L312), `evaluateCandidateDisplacement`:40, `validateContractChainability`; [`CandidatePhaseEvaluationSchema`](../../src/evolution-lab/reconstruction/moirai-schema.ts).
- **FACT:** Re-weaving looks up an existing `phase_id`, substitutes its phase/skill definition, validates chainability, and increments the manifest version. An absent phase returns `PHASE_NOT_FOUND`. It does not generate candidates, add/split/combine/remove phases, produce new transition topology, choose terminal conditions, or discover necessary modes.
- **Missing capability:** *Whole-workflow candidate construction and validated graph mutation planning,* followed by *comparative selection and manifest compilation*. Existing displacement and chainability functions can remain sub-operations.
- **MEASURED:** P11 demonstrates the absent-phase boundary.
- **Consequence:** Repeated local replacement alone cannot produce a lifecycle containing complementary stages from both sources, especially when no meaningful incumbent workflow exists.

### D14 — No enforced producer supplies the evidence used to choose the better path

- **Current functions/types:** `evaluateCandidateDisplacement`, `CandidatePhaseEvaluationSchema`, [`DifferentialBehavioralOracle`](../../src/evolution-lab/reconstruction/behavioral-oracle.ts), [`runEvalCommand`](../../src/evolution-lab/cli/eval.ts).
- **FACT:** Moirai consumes caller-provided `evidentiary_rung`, `talos_pass_rate`, and token counts; it does not create or bind an empirical trial. Assimilation passes neither candidate evaluation nor incumbent phase to Talos. Benchmark runners and differential trace comparison exist in separate command/API paths. No A-vs-reconstructed-A, B-vs-reconstructed-B, and universal-vs-both aggregate evaluation is mandatory before assimilation activation.
- **Missing capability:** *Prepare comparative task/rubric trials; accept host execution receipts and separate qualitative judgments; validate candidate/input identity; derive selection evidence and record rejected alternatives.* Define the intended task domain and required quality dimensions.
- **Consequence:** “Higher rigor” or “best practices” can be asserted numerically without executing the method claimed. Source-fidelity trajectory similarity should not automatically serve as the universal workflow's improvement objective.
- **Qualification:** This is a missing evidence producer/coordinator contract; a pure deterministic scoring helper need not itself own a host runner.

## D. Verification truth and tests

### D15 — Generated autonomous suites contain no behavioral oracle

- **Current functions:** `stageMicroSkills` at :939 and `ensureStagingArtifacts` at :1109 in [`assimilate.ts`](../../src/evolution-lab/cli/assimilate.ts); [`renderVerificationSuite`, substrate/engine.ts:407](../../src/evolution-lab/substrate/engine.ts#L407).
- **FACT:** Assimilation synthesizes tests with `expect(true).toBe(true)` when source tests are absent. The digest path generates structural/frontmatter and source-text checks. Test-file presence is not evidence of instruction following, shared-core fidelity, or task performance.
- **Missing capability:** *Generate or accept meaningful claim-linked evaluation cases and identify their method/evidence class.* Structural smoke checks may remain explicitly structural. Required behavioral claims need actual host execution or appropriately scoped semantic judgments.
- **Consequence:** Even executing the generated tautologies would not establish the advertised autonomous behavioral verification.

### D16 — Talos passes execution gates when execution is absent

- **Current function:** [`runTalosVerificationBarrier`, barrier.ts:87](../../src/evolution-lab/talos/barrier.ts#L87), especially :331 and :369.
- **FACT:** Without `testRunner`, Gate 3 only checks that test files are nonempty. Without `archOracleRunner`, Gate 4 has no architecture check. Without candidate/incumbent input, it has no candidate comparison. `executeTests` and `runNpmArchTest` options are declared but not used to execute those operations. The dependency gate ignores references to absent skill slugs. Thread/command provenance schemas are parsed without complete cross-artifact referential checks.
- **Missing capability:** *Evidence-aware gate outcomes distinguishing executed/pass, executed/fail, unavailable, and not-applicable, with explicit applicability and required receipt validation.* The host still supplies execution; the deterministic barrier must not convert its absence into a pass.
- **MEASURED:** P08 passes all four gates; P10 demonstrates correct blocking when failing runners are supplied. P09 shows downstream catalog trust in the attestation. The full navigation compiler adds missing-reference checks, so P08 is not evidence that its invalid fixture could be fully promoted.
- **Consequence:** A signed-looking boolean attestation can overstate evidence and admit untested candidates into later selection/catalog steps.

### D17 — Provenance and evidence ranks are not conserved end to end

- **Current functions/types:** `extractMicroSkills`, `ensureStagingArtifacts`, [`SubstrateComponentRecordSchema`](../../src/evolution-lab/substrate/schema.ts), `CandidatePhaseEvaluationSchema`, `PhaseProvenanceDigestSchema`, `runTalosVerificationBarrier`.
- **FACT:** Extraction marks components `TESTED` without execution. The component index schema does not preserve that rank as a defined field. Exemplar selection accepts explicit promotion or coarse rank weights. Thread defaults claim rungs 4–9 and contain placeholder digests. Re-weaving can default to `sha256-reweaved-ast`/`head`. Central provenance creation uses `source_path: "skills/SKILL.md"` and `[1,50]` instead of the real source range. During resume it receives all updated components and attributes them to the resumed framework. Talos reports the maximum declared thread rung, not a measured whole-workflow evidence guarantee.
- **Missing capability:** *Preserve exact lineage for every source membership and transformation, bind evidence to immutable artifact/rubric/task identities, and derive only the evidence claims supported by those receipts.* Decide how an aggregate snapshot identity includes all contributing source revisions and judgments; the current navigation snapshot argument is only the currently assimilated upstream SHA.
- **MEASURED:** P06 and P08; inventory records 39 central/physical provenance mismatches. No inference that a valid output hash proves upstream semantic correctness is allowed.
- **Consequence:** The substrate cannot reliably identify the strongest exemplar, reproduce the exact combined analysis, or invalidate dependent results when the actual source meaning changes.

### D18 — Existing end-to-end tests provide the expected Thread in advance

- **Current fixture:** [`createSampleRepositoryFixture`, end-to-end-assimilation.test.ts:70](../../tests/evolution-lab/end-to-end-assimilation.test.ts#L70).
- **FACT:** The fixture creates one already-structured TDD skill and a tautological suite, then writes a valid one-phase v2 Master Thread into the canonical substrate before assimilation. Subsequent assertions establish artifact generation, promotion, routing, and freshness for that prepared input.
- **Missing capability:** *An acceptance test boundary starting with two original source snapshots and no pre-authored shared atoms or universal Thread.* Combine deterministic recorded-judgment replay with a separate real semantic/behavioral evaluation run.
- **Consequence:** These useful integration tests do not exercise discovery of shared atoms, synthesis of source realizations, or creation of the Thread. Their green status cannot close D00.
- **Design obligation:** Add negative cases from P01–P09 and a small known-ground-truth overlapping corpus before the full pinned corpus. Record artifact dependency/invalidation assertions as well as file existence.

## E. State conservation, projections, and public completion

### D19 — Resumption does not preserve complete skill/index/mirror membership

- **Current functions:** `executeResumptionFlow`, `applyJudgmentSubmission`, [`updateSubstrateIndexForAssimilation`, assimilate.ts:802](../../src/evolution-lab/cli/assimilate.ts#L802).
- **FACT:** The fast path calls `updateSubstrateIndexForAssimilation` for all extracted skills/components. Resume writes only `judgmentResult.updatedIndex`. Relation application does not register every incoming source skill, preserve incoming atoms outside candidate pairs, or materialize all identical members. There is no staged source-skill inventory merged into the index at resume completion.
- **Missing capability:** *Reconcile the complete candidate snapshot after adjudication,* accounting for every source skill/atom, identical fast-path match, novel item, conflict, deletion, alias, physical bundle, and source realization. Enforce index/physical equivalence before approval.
- **Evidence:** Current code and P06. P12's 38 indexed vs 53 physical skills is consistent with this mechanism; its exact old execution history is UNKNOWN.

### D20 — Saved v1 workflow state cannot enter the current v2 projection

- **Current functions/types:** [`MasterThreadManifestSchema`](../../src/evolution-lab/reconstruction/moirai-schema.ts), `ensureStagingArtifacts`, `compileAndStageAssimilationNavigation`.
- **FACT:** Current code requires schema `2.0.0` and an explicit entry phase. The saved manifest is `1.0.0`. `ensureStagingArtifacts` copies it, after which schema validation rejects it. No Thread-specific migration is invoked in the assimilation path.
- **Missing capability:** *Versioned import/migration with explicit uncertainty and revalidation of entrypoints, gates, bypasses, provenance, and source references.* An arbitrary entrypoint insertion cannot substitute for a semantic workflow migration.
- **MEASURED:** P12's schema failures.
- **Consequence:** This checkout has an immediate projection blocker even after isolated navigation unit tests pass. Fixing it alone would leave A–D unresolved. The fail-closed schema validation itself is desirable.

### D21 — Navigation is downstream of synthesis and receives sparse metadata

- **Current functions:** [`compileNavigationProjection`, projection.ts:153](../../src/evolution-lab/navigation/projection.ts#L153), `withMasterPhaseCapabilities`, [`planTaskRoute`](../../src/evolution-lab/navigation/route-planner.ts), `compileAndStageAssimilationNavigation`.
- **FACT:** Compilation projects a supplied Thread and gate-approved skills; routing follows declared topology and does not synthesize one. Assimilation supplies empty `task_capabilities`, runtime preferences, and `verification_evidence`. The compiler adds `master-phase:<id>` capabilities for explicitly selected phase skills; this correctly avoids inventing broad task support. Off-route skills still lack meaningful task-fit/evidence metadata from the upstream process.
- **Missing capability:** *Produce accepted capability descriptions, task-fit contracts, evidence links, and a synthesized Thread upstream; project those inputs without making new semantic choices.* Define the boundary between natural-language task interpretation and structured navigation requests.
- **Consequence:** Adding a navigator to the current imported corpus cannot create the missing shared semantics or justify a universal route. Existing strict dependency/phase-reference checks should remain.

### D22 — Generated navigation instructions lack a concrete host invocation recipe

- **Current function:** [`renderUniversalNavigatorSkill`, projection.ts:447](../../src/evolution-lab/navigation/projection.ts#L447).
- **FACT:** The generated skill names `recommendFromNavigationCatalog(catalog, task)` and `planNavigationRoute(masterPath, catalog, task)` but does not show how a fresh shell-capable host imports/calls them, constructs the required structured task, or obtains a next-step request/result artifact. It does state the correct host-owned execution boundary.
- **Missing capability:** *A documented, tested host-callable seam for catalog inspection, recommendation, and successive route requests,* including data shapes, command/API binding, context/result references, errors, and continuation after the host executes a step.
- **Consequence:** A fresh host must infer integration details from package/source inspection. Whether a particular host can do so is UNKNOWN; a clean-session pilot is required before claiming a ready guide.
- **Boundary:** This can be a thin SDK/tool invocation recipe or documented command; it does not require a scheduler or a second workflow-state store.

### D23 — Public status conflates generation, structure, and execution

- **Current functions:** [`MetisSubstrateEngine.status`](../../src/evolution-lab/substrate/engine.ts), [`runMetisStatus` / `runMetisDigest`](../../src/cli/commands/metis.ts), `runTalosVerificationBarrier`, [`TalosVerificationHarness.verifySubstrate`](../../src/evolution-lab/talos/engine.ts).
- **FACT:** Metis human status renders `[verified]` from test-file existence; digest reports verification as generated; the barrier uses passing gate names for skipped execution; the other Talos harness emits a constant `architectural_invariants_status: "PASS"`. The two Talos paths also enforce different modularity limits (500 lines/30KB vs 2,000 lines/100KB) and different output conventions.
- **Missing capability:** *A claim-specific completion/status contract shared by public surfaces,* exposing source coverage, accepted semantic stages, reconstruction level, executed checks, quality comparison, and pending obligations. Define one policy source for modularity/verification applicability.
- **Consequence:** Humans and agents can overinterpret plausible labels. The previous session's false completion claim is an instance; its prevention belongs in status and acceptance contracts as well as agent instructions.

### D24 — Transaction and invalidation guarantees differ across public writers

- **Current functions:** [`digestDocument`](../../src/evolution-lab/substrate/engine.ts), [`resumeAssimilation`, diff-engine.ts:519](../../src/evolution-lab/substrate/diff-engine.ts#L519), [`AssimilationStagingManager.promote`](../../src/evolution-lab/substrate/lifecycle-engine.ts), `promoteManagedGeneration`, [`navigation reconciliation`](../../src/evolution-lab/navigation/reconciliation.ts).
- **FACT:** Direct digestion writes physical bundles before saving the index. Legacy index resumption and legacy promotion are distinct from the managed navigation generation path. Managed promotion plans, stages, backs up, and restores a broader set; source realizations and complete semantic result manifests are not yet part of that set. Navigation freshness establishes reproducibility of supplied projection inputs, not completion of absent upstream stages.
- **Missing capability:** *One explicit authority boundary for all writes to an approved generation,* with dependency-aware invalidation, source/judgment revision vectors, stale-evidence rejection, complete-output ownership, and rollback/recovery across the newly required outputs. Route or retire legacy bypasses explicitly.
- **Consequence:** An upstream writer can invalidate assumptions held by downstream projections. Crash-atomic visibility and concurrent-reader behavior of a broadened generation are UNKNOWN and require a design/validation decision; this diagnosis did not fault-inject the current managed promoter.

### D25 — Product contracts and implementation vocabulary are not reconciled

- **Current documents:** [CONTEXT](../../CONTEXT.md), [ADR-0031](../../docs/adr/0031-external-agent-controlled-llm-semantic-judgment.md), [ADR-0032](../../docs/adr/0032-semantic-independence-of-canonical-components.md), [ADR-0033](../../docs/adr/0033-epistemic-skill-digestion-and-synthesis-substrate.md), [assimilation spec](../epistemic-skill-assimilation/spec.md), [navigation spec](../skill-navigation/spec.md).
- **FACT:** The domain already promises shared atoms, modal cores, source emulation, and Golden Path recalibration. ADR-0033 rejects monolithic hybrids and specifies two-level modular reconstruction. The resolved assimilation spec also prescribes threshold/top-K diagnostics and uses a different B1–B9 ordering from the current metamodel. Current `metamodel/schema.ts` and the `evolution-lab` skill use Contracts/Operations/Workflows/Traits/Policies/Artifacts/State/Adapters/Verification, with Verification at B9; parts of assimilation documentation refer to B7 Verification. The later navigation work deliberately assumes an already-approved substrate and Thread.
- **Missing capability:** *A single consistent behavioral contract and traceability map from each requirement to a production path and appropriate acceptance evidence.* Reconcile amended ADR precedence, basis numbering, meaning of "micro-skill", evidence ranks, and definitions of reconstruction/synthesis success.
- **Consequence:** Completing downstream tickets and isolated helper tests can be mistaken for completion of the earlier product promise. Update the contract and tests together; adding another prose reminder alone will not close D00.

## Module responsibility matrix for design

| Module boundary | Existing useful functions | Missing accepted-result responsibility | Defects |
| --- | --- | --- | --- |
| CLI/lifecycle coordinator | `runAssimilateCommand`, `runReplayCommand`, stage persistence | Require and resume the complete semantic → realization → evaluation → projection process | D01, D06, D12, D19 |
| Canonical IR / substrate schemas | Typed components, skills, classes, contexts | Conserve identity, realization recipes, evidence and aggregate generation inputs | D02, D17, D25 |
| Discovery/extraction | Sealed source reads, AST chunks, provenance slices | Produce structural evidence for external semantic atomization and anchored bundling | D03, D04, D11 |
| Evidence/basis/core tooling | Revision-bound prepare/submit/continue and audits | Bridge accepted results into assimilation and shared bundle compilation | D01–D06 |
| Metis diff/adjudication | Hashing, requests, five relation categories | Complete comparison scope, immutable review bindings, aggregate dispositions | D05–D07 |
| Chimera | Modal renderers and explicit component/mode inputs | Execute an accepted realization plan without unreviewed heuristics or lost mode bodies | D07, D08 |
| Source reconstructors | Snapshot conservation, native/portable outputs | Assemble source views around the same accepted common core and prove fidelity | D09, D10 |
| Dependency/Proteus layer | Manifests, alias/context dispatcher | Compile complete source emulation maps and hermetic closures | D11, D12 |
| Moirai | Chainability, incumbent replacement and hysteresis | Propose/validate/select whole workflow graphs from source capabilities | D12–D14 |
| Evaluation/host boundary | Injected benchmark runners and differential trace oracle | Produce source-fidelity and universal-quality receipts with explicit applicability | D14–D17 |
| Talos | Schema/DAG checks and injected runner handling | Require real evidence for each mandatory gate, preserving unknown/unavailable states | D15–D17, D23 |
| Navigation | Catalog, strict route planner, generated outputs | Consume rich accepted semantics and provide a tested host invocation recipe | D20–D22 |
| Managed activation | Drift protection, staged output plans, backups/restore | Include all semantic/source/shared/path outputs and close direct-write bypasses | D19, D20, D24 |
| Public status / acceptance | Envelopes, inventories, tests | Report obligation completion; test the actual two-source user outcome | D18, D23, D25 |

The design is complete only when every D01–D25 entry has a disposition, an owner, a concrete contract change or explicit justified exclusion, and a falsifying acceptance case. A disposition can preserve an existing helper while adding its missing caller/validator; it need not imply rewriting that helper.
