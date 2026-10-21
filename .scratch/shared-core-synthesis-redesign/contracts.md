# Accepted-result, module and host contracts

Status: ready-for-agent
Parent: [Shared-core synthesis](spec.md)

All types, functions and CLI grammar introduced here are **proposed**; existing functions are named explicitly as existing. Contract notation is language-neutral even where signatures use TypeScript syntax. Implement strict schemas and public-boundary integration tests; names may change together with callers, but obligations must survive.

## 1. Immutable objects and schemas

### 1.1 Common representation

`Digest` is a full lowercase SHA-256 digest. `ObjectRef<T>` is `{kind, id, revision: Digest}`. References resolve through CAS; the resolved object's kind/id/hash must agree. Existing logical IDs are retained when their meaning is retained; split/merge events allocate new logical IDs and preserve explicit lineage. A class or source realization does not overwrite the source atom's identity.

Canonical serialization is UTF-8, LF, sorted object keys, no undefined/non-finite values, stable order for set-valued arrays, and preserved order for ordered recipes/transitions. Hash `domain_separator + schema_version + canonical_payload`; exclude each object's own computed digest field. Reject unknown schema versions. Byte assets hash exact bytes; they are never normalized as text. Operational timestamps, host run handles and durations may occur in detached logs but do not perturb deterministic IR/rendering identity.

Use per-stage input roots. A bundle's build root contains its accepted composition inputs, not later evaluation or selection receipts. Workflow candidate artifacts are compiled **before** trials, and selection references the exact evaluated candidate bytes; do not rerender evaluated bundles with a later global root. A navigation projection can have its own input root. Final generation identity includes all earlier roots, outputs and acceptance receipts. No child output embeds a final ancestor/generation digest that also hashes that child.

### 1.2 Authoritative model extensions

| Schema (owner) | Required fields beyond existing v1 model | Key validation |
| --- | --- | --- |
| `SourceRevision` (ingestion) | framework ID, canonical repository identity/aliases, commit, tree, snapshot overall digest, snapshot-manifest digest, archive digest, discovery config version | Sealed archive membership and hashes/modes agree; repository locator alone is not identity. |
| `SourceInventory` (extraction) | full included/excluded paths, file kind/mode/size/hash or exclusion metadata, every skill/command anchor, shared support associations, discovery dispositions | Every snapshot path accounted for; every source skill has stable version ref; unsupported/excluded required material blocks semantic completeness. |
| `SourceSpan` (metamodel v2) | source ref, path, file hash, `[startByte,endByte)`, derived lines, role | Bounds and bytes verify; line numbers cannot stand in for byte identity; symlink content is its target bytes. |
| `ComponentDefinitionV2` (metamodel) | immutable ref; dimension name/version; normative clauses/body; applicability; constraints; input/output contract refs; dependency refs; `origin: source\|derived`; source witnesses and derivation refs | Source origin requires actual spans. Derived origin requires accepted derivation and all witnesses; no invented physical source path. Semantic relationships cite judgments. |
| `ComponentInstanceV2` (metamodel) | ref, definition ref, source skill/workflow use site, typed parameter and mode bindings, obligation mapping | Complete required bindings, domain compatibility, stable use-site identity; no inline substitute canonical body. |
| `SourceObligation` (metamodel) | ref, skill membership, normative statement, applicability, source span refs, strength/exceptions | All behavioral statements receive mappings and review; one span may witness several obligations. |
| `BasisAuditResult` (evidence) | atom-set root, per-atom responsibility/split rationale/removal witness, independence comparison scope, whole-source coverage, accepted/uncertain/negative judgments | No acceptance on category assignment or only per-atom presence; full scope and source units required. |
| `RelationScope` (evidence) | source/base vector, sorted atom refs, canonical cell ordering/count/page digests, reused judgments, block partitions, complete-root digest | Covers U×U triangular scope without heuristic exclusions; reused results bind all semantic/context inputs. |
| `RelationResult` (evidence/core) | cell/block ref, relation, direction/domain, rationale, uncertainty, source witnesses; residual or modal proposal refs where relevant | Duplicate/foreign/stale cells rejected; body/context equality is not inferred from hashes. |
| `SharedClassResult` (metamodel/evidence) | member refs, common domain, canonical definition, exemplar selection, consistency/coverage judgment, member-to-core mappings | Every member resolves; contradiction triangles fail; no class ID from display name. |
| `CompositionPlan` (synthesis) | accepted class/set audit refs, bundle specs, all source realization recipes, mode specs, asset/localization and alias maps, capability metadata, practice dispositions | Every atom/source obligation has a disposition; all canonical behaviors have accepted bodies and dependency mappings. |
| `BundleDefinition` (metamodel) | ref, single-responsibility claim, entry operation/recipe, atom instance refs, typed contracts, capability/runtime requirements, dependencies by kind, asset refs, failure behavior, evaluation claims | One accepted operational responsibility; all dependency/asset refs resolve; no copied shared operational body in consumer facade. |
| `ModeDefinition` (synthesis) | ref, invariant refs, typed parameters, predicate AST, complete mode-specific bodies/refs, defaults, forbidden combinations, source bindings | Complete mode coverage, default/overlap rules, no unknown guard used as false, constraints preserved. |
| `SourceRealization` (reconstruction) | source skill-version ref, ordered/branched bundle-instance recipe, mode bindings, delta refs, context mappings, aliases/arguments, native/portable target profile, obligation coverage | Every source skill accounted for; closed assets/dependencies; no archive text used as executable fallback. |
| `ArtifactSet` (reconstruction) | root ref, relative output paths, content digests/modes/link targets, resolved definition closure, build-input root, profile | Safe paths, exact bytes, no missing/unexpected outputs; symlink targets checked without following escapes. |
| `WorkflowProposal` (Moirai) | ref, domain/capability inputs, complete graph, entry/terminals/guards/gates/recovery/bypasses, source contributions, edit plan vs incumbent, practice dispositions | Whole graph valid, meaningful topology changes permitted, no unreviewed template as acceptance. |
| `WorkflowSelection` (Moirai/evidence) | candidate refs, trial/quality refs, hard requirement results, comparison vectors, default/profile rationale, alternatives, unresolved dimensions | Exact evaluated subjects; missing required evidence blocks; default judgment is distinct from dominance claim. |
| `MasterThreadV3` (reconstruction) | whole-graph plan/selection refs, exact bundle instances, terminal states, typed guard AST, scoped claim/evidence refs, complete revision vector | v2 route invariants retained; explicit endings and bounded recovery; no global maximum rung. |
| `DerivedMetisIndexV2` (substrate) | accepted-result root, ref-keyed definitions/classes/instances/bundles/source realizations, memberships, physical closure and evidence refs | Key exactly encodes record ref; no independent normative body; expected index set equals generated set, including identical/source-only members. |

The new multi-source manifest references `CanonicalIRDocumentV2` source fragments and canonical definitions. A per-framework IR export is a view over these same refs, not a second import that renders a new copy. Existing IR `skills`, `component_instances`, `workflow_definitions`, remainder and relationship machinery are extended rather than discarded. CAS stores immutable objects; the run manifest stores only accepted roots/obligations and compare-and-swap revision.

### 1.3 Predicate and dependency contracts

Predicate nodes are `constant`, `field_exists`, `equals`, `in`, `and`, `or`, `not`; fields come from typed task context, declared mode parameters or host-reported transition facts. No arbitrary JavaScript, shell evaluation or NL-to-code inference. Evaluation returns true/false/unknown. Unknown yields a checkpoint or keeps a mandatory gate applicable. Unsupported predicate form is a validation error, not a provider fallback.

Bundle dependencies retain `setup`, `policy`, `subskill`, `verification`, `required` (default true), and invocation site. A policy applies before and throughout its consumer; a verification follows it. Definition dependencies must be acyclic. Workflow recovery may loop only with a declared progress/bound condition and host checkpoint; it is not a permitted cycle in the atom dependency DAG.

## 2. External work protocol

### 2.1 Prepare

`WorkRequest` requires:

- `request_id = digest(kind, schema, immutable inputs, scope, rubric/policy)`, `kind`, request-schema/rubric/policy versions.
- Run ID for routing, run revision, stage name, pinned base generation, complete source revision vector, input/result roots and prerequisite acceptance refs.
- Full `scope` membership or deterministic paged membership root; readable evidence refs and byte/context witnesses for **every** member.
- Expected result schema, hard constraints, requested claim class/method, completion predicate and allowed partial unit keys.
- `pending_keys`, accepted/reused verdict refs and unresolved contradictions. A host can fetch every page through `compose show --request ... --page ...`.

Request IDs are stable across identical preparations. Arbitrary host chunking cannot change the total declared scope. A host may choose model/provider and batch size; the CLI does not.

Work kinds: `inventory-exclusions`, `atomization`, `basis-audit`, `relations`, `set-core-audit`, `composition`, `realization-fidelity`, `workflow-proposals`, `trial-plan-review`, `execution`, `qualitative-evaluation`, `workflow-selection`, `workflow-migration`, `host-pilot`. Inventory exclusions need external review only where semantic scope/required material is disputed. Deterministic structural checks are performed locally and produce typed structural receipts, not fabricated semantic submissions.

### 2.2 Submit and accumulate

`WorkSubmission` requires `request_id`, kind/schema, exact input/scope/source/base digests, submitter/host identity, evidence method and trust profile, verdicts by immutable scope key, rationale, uncertainty, source/artifact evidence refs, and optional explicit `supersedes` accepted verdict refs. For executions also require trial IDs and raw receipt binding from §6. A run ID alone is never enough to bind a submission.

Acceptance algorithm:

1. Resolve/hash all referenced objects; reject schema mismatch, unknown input, foreign framework/revision, wrong rubric/policy and stale run/base binding before mutation.
2. Validate every verdict key belongs to the requested scope and its cited witnesses belong to the correct subjects. Equivalence/conflict judgments require evidence for **both** sides; source spans cannot come from an unrelated skill or merely exist somewhere in the bundle.
3. Reject duplicate keys within a submission, even if their verdicts agree. An exact replay of a previously accepted entire submission digest is idempotent and returns the prior receipt.
4. A new verdict for an already resolved key must explicitly supersede that exact previous verdict. No latest-wins merge. Supersession creates a new result revision and transitive invalidation. Concurrent incompatible submissions return `VERDICT_CONFLICT` with prior/new refs; keep raw proposals, do not select either silently.
5. Validate relation block coverage: blocks enumerate precise cells; overlap with explicit/reused cells is rejected except exact same accepted receipt reuse. Uncertain/negative dispositions are stored as pending/rejected evidence, never an accepted semantic fact.
6. Validate cross-verdict invariants and class/set aggregation. Partial internally consistent submissions may accumulate, but cannot emit an accepted stage root until all completeness conditions hold. An atom split invalidates the affected scope and prepares a new request; old cells remain historical receipts.
7. Commit submission refs and updated pending-key set atomically under the analysis-run manifest revision. On revision conflict return `RUN_CHANGED`; the host reloads status and resubmits only still-applicable work. No active-generation write occurs.

`SubmitResult` is `{accepted_submission_ref, resolved_keys, pending_keys, conflicts, invalidated_refs, next_requests, stage_status}`. Transport acceptance, semantic confidence, stage completeness and gate approval are separate fields.

### 2.3 Continue, rejection and status

`continue` computes deterministic work until it reaches required external evidence, a validation failure or a ready activation candidate. It returns `advanced|awaiting_judgment|awaiting_execution|blocked|ready_to_activate|active`, plus stage roots, pending obligations and next request artifacts. “Blocked” here is an analysis result describing missing/failed prerequisites, not a host task state or an instruction to stop unrelated analysis.

CLI exit codes: 0 for a valid command/result (including normal awaiting-work results), 2 for invalid invocation/schema/foreign input, 3 for a rejected required obligation, 4 for stale/concurrent/drift conflicts, 5 for unavailable required execution/environment. Public JSON additionally exposes `run_complete`, `approval_state`, `activation_state`; exit 0 alone never means synthesis complete. Reproduction's historical exit-1 convention remains a separate diagnostic tool.

Pending obligations are immutable records `{id, stage, scope_key, requirement_ids, claim_ref, required_method, minimum_evidence, reason, predecessor_refs, prepared_request_ref}`. A run keeps their current derived states. Errors preserve stage receipts and report actionable unresolved keys. Resume always revalidates input roots and stage dependencies; it never reads mutable current substrate state as the pinned base.

## 3. Stage transitions

Every row inherits §1–2 identity, partial submission, rejection, resumption and invalidation rules. Outputs are immutable accepted result references; a proposal or incomplete receipt has no such authority. `S00`…`S12` are analysis stage IDs, not host runtime phases.

| Stage and owner | Immutable inputs → output | Evidence and completeness predicate | Pending/reject behavior; resume and invalidation |
| --- | --- | --- | --- |
| S00 Inventory — ingestion/extraction | ComposeRequest, base generation, source snapshots/discovery config → InventorySet | Verify sealed hashes/modes, every included/excluded path and all skill/command/support anchors. Inventory review resolves excluded required material. | Missing archive or required excluded unit blocks. Persist missing paths; resume with corrected snapshot/scope as a new input revision. Source/config change invalidates descendants. |
| S01 Atomization — evidence/submit | InventorySet, prepared chunks/spans → SourceIRSet proposal accepted for audit | External source-bound atoms, obligations, relationships and remainder mappings for all source units; syntax/byte coverage validates. | Unclassified normative spans and malformed metadata stay pending. Bad IDs/spans reject. Correct by new atomization submission; downstream set roots invalidate. |
| S02 Basis — evidence/basis-audit | S01 atom/obligation set and full evidence → AcceptedBasis | Per-atom atomicity and removal witnesses, complete within-source independence scope, whole-source semantic coverage accepted; no unresolved within-source redundancy. Cross-source overlap remains for S03. | Uncertain/negative audit requests split/merge/coverage repair, reopening S01. Reuse unchanged audit units only with identical inputs; whole-set root always revalidated. |
| S03 Relations/core — evidence/core + Metis diff | AcceptedBasis plus pinned base accepted atoms → AcceptedSharedCore | Complete pair/block cell accounting, each atom disposition, class consistency and set-level partial/many-to-many factoring audit. | Unresolved cells/conflict aggregation stay pending; unsafe class union rejects. Resume cells independently; atom-set/source/context change invalidates scope completeness. |
| S04 Composition — Chimera/evidence | AcceptedSharedCore + source obligations/contracts/assets → AcceptedComposition | Accepted canonical bodies, bundles, complete mode bodies/predicates, per-source recipes, aliases/assets/context/capability contracts; all source obligations mapped. | Missing delta/mode/asset/unsupported source behavior blocks. Request semantic repair, not renderer guesswork. Changes invalidate bundle and realization closures. |
| S05 Compilation — Proteus/reconstructors | AcceptedComposition + compiler/target profile versions → BundleAndRealizationArtifactSet | Pure deterministic compilation; all 53 source skill versions represented; hermetic dependency/asset closure and index/physical equality; archive bytes/modes/link types conserved. | Missing core refs/unsafe paths/default substitutions reject; preserve compiled diagnostic artifacts. Resume reproducibly from plan; compiler/profile/asset changes invalidate dependent evidence. |
| S06 Source fidelity — roundtrip/evaluation/Talos | Original snapshots + exact S05 executable closures + task/rubric/host profiles → SourceFidelityResultSet | Per-skill semantic fidelity plus structural receipts and actual differential trials for A and B; all applicable constraints and strata pass. | Required runner unavailable, uncertain judgment or fidelity regression blocks. Resume remaining trials/judgments, retaining failures; any evaluated subject/task/host change invalidates only relevant receipts/aggregates. |
| S07 Workflow proposals — Moirai/evidence | Accepted bundles/capabilities, source workflow constraints, domain policy, S06 results, optional incumbent → AcceptedWorkflowCandidateSet | External whole graphs and all practice dispositions; chainability, gates, topology, terminals, mode/branch coverage validate. | Missing phase support or copied template without contribution evidence rejects. Unresolved profile/default requests more proposals. Capability/domain/source change invalidates proposals. |
| S08 Comparative trials — evaluation | Exact compiled candidate graphs + both original baselines + preregistered trial plan/rubric → QualityComparisonSet | All applicable task/seed/iteration subjects have execution and qualitative receipts, hard constraints and uncertainty evaluated; source and universal objectives separated. | Missing/foreign/duplicate trials reject or remain pending; insufficient precision stays inconclusive. Resume declared next batch; subject/rubric/checker/config change invalidates affected comparisons. |
| S09 Selection/Thread — Moirai/reconstruction | S07 candidates + S08 comparisons + selection policy → AcceptedSelectionAndThread | Non-compensatory checks, documented default/profile rationale and incomparable alternatives, practice accounting; chosen Thread is exact validated candidate graph plus external selection refs. | No justified default or unsupported superiority claim blocks selection. Host may supply a focused product answer as a versioned policy input. New selection/policy/evidence invalidates downstream projections. |
| S10 Navigation — navigation projection/host pilot | AcceptedSelectionAndThread + eligible bundle metadata/evidence + overlay/passthrough/slug inventory + renderer version → AcceptedNavigationSet | Catalog, Master Path, navigator, complete `.agents/skills` projection; all refs/digests; clean-host installed CLI pilot, result and recovery handoff; drift/slug checks. | Empty capability data, stale attestation, collision or absent executable recipe rejects. Resume from exact staged generation candidate; renderer/namespace change invalidates projection/pilot. |
| S11 Approval/sealing — Talos/generation | Accepted roots S00–S10 + gate policy + complete output closure → ApprovedGeneration | All R01–R09 candidate obligations satisfied, no required unavailable/pending/failed evidence; output set exactly matches manifest; all evidence current/trusted. | No boolean bypass. Persist exact failed/unknown obligations; corrected evidence creates new approval root. Any dependent invalidation revokes eligibility of this candidate. |
| S12 Activation — lifecycle generation authority | ApprovedGeneration + expected-active pointer + namespace/drift preconditions → ActivationReceipt | Tested filesystem capability; one pointer swap after verification; receipt identifies old/new and commit point; Git/audit policy observed. | Before swap failure leaves prior active. After swap audit repair reports actual active state. Resume via intent/pointer inspection; BASE_CHANGED requires explicit rebase. Source/judgment changes produce a new generation, never edit the active one. |

For S10, the pilot opens a sealed **candidate** manifest by explicit path; it cannot open the active pointer as though the candidate were already approved. S11 approval attests the evaluated closure. S12 is an activation fact; R09 is “ready and activated atomically” only after S12, while S11 may truthfully report “approved, inactive”. No S12 evidence is needed to hash S11 approval, avoiding an activation identity cycle.

## 4. Public command and coordinator contracts

Proposed grammar in the existing `src/evolution-lab/cli/runner.ts` / `ariadne lab` bridge:

```text
evolution-lab compose start --request compose-request.json --out <analysis-root> --json
evolution-lab compose status --run <id> --json
evolution-lab compose prepare --run <id> --stage <stage> --json
evolution-lab compose show --request <id> [--page <n>] --json
evolution-lab compose submit --run <id> --submission <file> --json
evolution-lab compose continue --run <id> --json
evolution-lab compose rebase --run <id> --base <generation> --json
evolution-lab compose replay --request <file> --receipts <dir> --out <isolated-root> --json
evolution-lab compose activate --run <id> --expected-active <generation|none> --json
evolution-lab compose rollback --generation <id> --expected-active <id> --json
evolution-lab compose migrate --legacy-root <path> --out <isolated-root> --json
```

`ComposeRequest` requires ordered source registrations with commits (resolve symbolic refs **once**, then pin), pinned base or explicit empty base, hard invariants, task-domain/profile policy, discovery/target adapter requirements, evaluation policy, output root and compiler/policy versions. For initial acceptance the request contains the two exact commits in spec §1.1. It may contain any number of sources; incremental composition includes all retained base contributions in the new generation identity.

`compose replay` verifies already accepted receipts against exact request dependencies; it does not run a model or silently treat recorded execution as a fresh run. Mark execution reuse and original host/time scope. `migrate` only inventories/imports and produces a shadow candidate with missing obligations; it cannot auto-approve the legacy state.

Proposed APIs (all domain payloads validated at CLI/SDK boundary):

```text
startComposition(request: ComposeRequest, store: AnalysisArtifactStore): Promise<RunStatus>
prepareStage(runRef: RunRef, stage: StageId): Promise<WorkRequestSet>
submitStage(runRef: RunRef, submission: WorkSubmission): Promise<SubmitResult>
continueComposition(runRef: RunRef): Promise<RunStatus>
rebaseComposition(runRef: RunRef, base: GenerationRef): Promise<InvalidationPlan>
describeCompletion(runRef: RunRef): Promise<CompletionReport>
```

The coordinator lives under a proposed `src/evolution-lab/composition/` boundary, which owns only analysis prerequisites, accepted roots, obligations and external handoffs. `AnalysisArtifactStore` is a private CAS/run-artifact persistence interface using existing lab storage facilities; it is not exported as a public graph-storage primitive. Host scheduling and provider/runner invocation never appear in these signatures.

## 5. Existing modules: keep, change, call, retire

| Existing path/symbol | Planned change / proposed contract | Required caller/validator |
| --- | --- | --- |
| `ingestion/snapshot-ingestion.ts`, `extraction/discovery.ts`, `evidence/prepare.ts` | Keep sealed reads/chunks; extend full inventories, support many-to-many membership, byte-span coverage and typed exclusions | Coordinator S00/S01; validate all paths and required excluded material, including mode `120000` links |
| `extraction/decomposition.ts: analyzeSnapshotFiles`, `inferDimension`, `createRelationships` | Produce structural facts/hints only; no accepted keyword categories or all-compatible edges | `runAnalyzeCommand` returns proposal/evidence. Remove internal `Tier2Classifier`/`--enable-llm` semantic callback from public accepted path; old flag errors with prepare/submit guidance |
| `evidence/submit.ts`, `basis-audit.ts`, `core-classification.ts` | Reuse source validation and status logic under common request envelope; replace overwrite merges with explicit supersession; add atomization/whole-set scopes | `submitStage` and all legacy evidence CLI adapters use the same validators; core extends beyond two-framework equivalences/extensions |
| `metamodel/schema.ts` | IR v2 reference, source/derived origin, obligation/realization/bundle definitions; current basis names authoritative | All accepted compilers and exports require v2; old IR imported as proposals through versioned adapter |
| `substrate/diff-schema.ts`, `diff-engine.ts: partitionCandidateBatch` | Replace authoritative `NormalizedComponent` with referenced accepted definitions. `planComparisonScope(atomSet, base, policy): RelationScope`; diagnostics may order pages only | S03; validator proves all pair/block cells accounted for; no NOVEL/hash fast-path semantic conclusion |
| `diff-engine.ts: applyJudgmentSubmission` | Replace index mutation with `acceptRelationSubmission(request, submission, accumulated): RelationProgress`; aggregate `buildSharedCore(scope, verdicts, setAudit): AcceptedSharedCore` | S03 completeness gate; source/rubric/digest checks, class consistency, per-atom aggregate dispositions |
| `synthesis/chimera.ts` modal helpers; `synthesis/engine.ts` | `validateCompositionPlan(core, proposal): CompositionProgress`; pure accepted-plan renderer. Retire name/keyword/polarity/priority semantic choices from approved output | S04; complete mode bodies/constraints required. Pending proposal renderer output cannot be passed as accepted |
| `reconstruction/reconstructors.ts`, `snapshot-reconstruction.ts` | Keep archival restore separately. Add `compileSourceRealizations(plan, definitions, target): ArtifactSet`, `compileBundles(plan, definitions): ArtifactSet` | S05 invokes both for every source skill. No synthetic single hybrid skill ownership. Target parser and manifest closure validation required |
| `substrate/manifest-parser.ts`, `reconstruction/proteus-dispatcher.ts`, `proteus-schema.ts` | Keep dependency parsing/alias/context concepts; add complete alias/argument and immutable bundle-instance mappings plus loader | Source facade compiler and `nav load`; hermetic validation must run, not merely parse frontmatter |
| `substrate/engine.ts: digestDocument`, `digestSource` | Remove direct approved writes; return prepared proposals or call coordinator. `buildMetisIndex(acceptedIR, artifacts): DerivedMetisIndexV2` is pure | All digest callers including `src/cli/commands/metis.ts`; reject direct legacy index save into active roots |
| `cli/assimilate.ts` fast/resume paths | Replace `extractMicroSkills`, file patching and `ensureStagingArtifacts` authority with coordinator adapters; preserve command compatibility/status where possible | Both initial and resume paths reach same S00–S12 contracts. Incoming source registration/deletion reconciliation uses full inventories |
| `cli/replay.ts`, `synthesize.ts`, `reconstruct.ts`, `reconstruct-snapshots.ts` | Replay accepted results through coordinator; synthesize consumes accepted plan or emits requests; reconstruct distinguishes archive vs realization | No lower-level command can publish approved state or claim complete synthesis for a partial product |
| `reconstruction/moirai-engine.ts`, `moirai-schema.ts` | Keep chainability and local replacement. Add `validateWorkflowProposal`, `prepareWorkflowTrials`, `selectWorkflow`, `compileSelectedThread`; v3 schema | S07–S09 production coordinator invokes them. `evaluateCandidateDisplacement` receives derived comparable receipts, not trusted caller ranks |
| `evaluation/engine.ts`, `cli/eval.ts`, `reconstruction/behavioral-oracle.ts`, `roundtrip/*` | Keep objective aggregation/differential oracle; adapt immutable subject/trial/host binding and per-skill strata; qualitative results through external requests | S06/S08, both baselines required as applicable. Semantic roundtrip evaluates actual assembled closure. Surrogate remains explicitly non-empirical |
| `talos/barrier.ts`, `talos/engine.ts` | One claim-aware `evaluateObligations(subject, requirements, receipts, policy): GateReport`; no constant architecture PASS, no absent-runner pass | S06/S08/S11, public status/catalog validator. Legacy injected runner adapters emit receipts and block when unavailable |
| `navigation/candidate-catalog.ts`, `projection.ts`, `route-planner.ts` | Preserve ranking/routing invariants; consume ref-bound gates/rich capabilities and Thread v3; render concrete CLI handoff | S10 inputs are accepted roots, not directory scan + blanket attestation; CLI adapter enforces generation pinning |
| `navigation/reconciliation.ts`, `substrate/lifecycle-engine.ts` | Reuse drift/output planning, replace multiroot approved writes with immutable generation materialization/single-pointer activation | Sole generation authority S12. `promote` without complete ApprovedGeneration errors; no optional legacy branch |
| `daemon/engine.ts`, `cli/daemon.ts`, assimilate polling | Observe source changes and prepare an analysis run/request; never invoke model/provider or bypass acceptance | Same coordinator entrypoint; host owns recurring polling schedule and agent execution |
| `src/cli/commands/metis.ts`, CLI envelopes, status surfaces | Shared `CompletionReport`; label proposal/generated/structure/semantic/execution/active separately | Public-boundary tests assert no `[verified]` from file existence and no hidden completed state |

All changed production callers are part of the delivery scope, including SDK entrypoints and daemon fast paths. Preserve useful low-level tools as read-only/proposal-producing utilities; remove their ability to write the approved root. Compiler size limits come from one Talos policy. Navigation still enforces referential integrity even when Talos has already checked it; checks protect different public boundaries with one shared invariant implementation.

## 6. Trial/evidence/approval contracts

`TrialPlan` contains track (`source-fidelity|universal-quality|host-pilot`), claim refs, exact baseline/candidate ArtifactSet refs, task/fixture/checker/rubric digests, per-subject applicability, hard constraints, host capability/model/provider config digest, seed/iteration schedule, metrics/thresholds, confidence/stopping rule and explicit allowed N/A rationale. It is frozen before execution. `TrialRequest` names one unique plan/subject/task/iteration/seed cell. Trial IDs derive from that tuple, not timestamps.

`ExecutionReceipt` contains request/trial/subject closure refs, plan hash, host identity/trust policy, environment and actual loaded definitions, run handle/time, command/tool trace ref, task output/artifact hashes, checker output ref, exit status, failures, measured metrics with units and assertion identities. Raw logs/CAS artifacts must be retrievable. `QualitativeReceipt` separately names trial artifacts, rubric version/item keys, external judge identity, rationale, uncertainty and scores/verdicts. Counts/ranks copied from a caller without receipts are not accepted.

`validateExecutionReceipt(request, receipt, artifactResolver, trustPolicy)` rejects wrong subjects/task/seed/iterations, absent logs/artifacts, impossible measurements, duplicate trials, stale rubric/config, mixed source/native/portable targets and a mismatched load trace. Receipt integrity is not proof of a truthful host; the trust policy is explicit in approval. A runner unavailable before execution produces an unavailable result, not an empty execution receipt.

`aggregateTrialResults(plan, executions, qualitative): ComparisonResult` requires exactly the planned applicable cells (including failures/inconclusive outcomes), keeps per-skill/task strata, applies the stopping rule, and returns pending cells/uncertainty rather than padding metrics. Source-fidelity trajectory checks do not run as universal-quality objectives. Task-local structural checkers and source-only activation need explicit profiles; runner absence cannot make them N/A.

`GateRequirement` is `{id, requirement_ids, claim, subject_ref, applicable_predicate, required_method, minimum_rung?, rubric_ref, allowed_nonapplicability, mandatory}`. `GateOutcome` includes applicability evaluation, `passed|failed|pending|unavailable|not_applicable`, demonstrated method/rung, receipt refs, assertion coverage and reasons. Numeric rung is derived by matching the actual method and claim class against the project's ladder; no coarse `TESTED` mapping and no maximum over unrelated phase declarations.

Four familiar gate groups may remain for display (schema, dependencies/context, behavioral verification, architecture/quality), but each contains typed obligations rather than one permissive boolean. Approval is the conjunction of mandatory applicable outcomes; unknown applicability is applicable. Optional weak evidence is shown separately. `all_gates_passed` may be a derived compatibility field only when this conjunction is true, never independently supplied.

`ApprovedGeneration` is `{schema, generation_ref, input_roots, source_vector, accepted_stage_refs, complete_artifact_manifest, gate_report_ref, completion_report_ref, policy/compiler_versions, retained_cas_roots}`. Generation sealing validates transitive closure, output hashes/modes and all mandatory requirements. The output manifest includes restored archives/link metadata, shared bundles/assets, source native/portable views, index/provenance/commands, Thread, catalog/Master Path/navigator and discovery ownership. Approval need not include an activation receipt that does not exist yet.

## 7. Dependency ownership and change radius

The high-radius design changes **12 responsibility boundaries**, enumerated below. This is a set of affected boundaries, not a measured LOC estimate or a claim that every file in a directory changes. Static imports, schemas, data authority, CLI handoffs, deployment and migration edges are covered explicitly.

DSM codes: `S` static interface dependency, `D` schema/data reference, `H` host request/result handoff, `E` analysis invalidation/audit event, `M` migration compatibility. A row consumes the column; omitted cells mean no designed direct dependency. This is a proposed boundary matrix, not a complete measured import graph.

| Consumer \ provider | I ingest | IR | J judgments | C coordinator | B bundles | R realizations | W workflow | V evaluation | T gates | N navigation | G generation | H host |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| I ingest | — | D | | | | | | | | | | |
| IR model | | — | | | | | | | | | | |
| J evidence | D | SD | — | | | | | | | | | H |
| C coordinator | SD | SD | SD | — | S | S | S | S | S | S | S | H |
| B bundle compiler | | SD | D | | — | | | | | | | |
| R source compiler | D | SD | D | | SD | — | | | | | | |
| W Moirai | | SD | D | | D | D | — | D | | | | |
| V evaluation | D | D | D | | D | D | D | — | | | | H |
| T Talos | | SD | D | | D | D | D | SD | — | | | |
| N navigation | | D | | | D | D | SD | D | D | — | | H |
| G generation | D | D | D | | D | D | D | D | SD | SD | — | |
| H host seam | | | H | H | H | H | | H | | H | H | — |

Coarse conceptual dependencies may involve accepted output refs rather than module imports: for example Moirai reads evaluation results, but evaluation execution need not import Moirai's coordinator. Place shared payload schemas in metamodel/evidence contracts to avoid cyclic imports. Talos approval consumes the host-pilot receipt as generic evidence; it must not import navigation's projection controller. The generation authority verifies an approval and materializes a closure without calling the coordinator back. Architecture tests enforce these import directions.

Ownership and cross-cutting coupling:

| Coupling class | Owner and boundary | Transitive radius and preservation rule |
| --- | --- | --- |
| Static | IR schemas shared; pure compilers; coordinator calls stages; activation authority writes approved state | Entry CLI/daemon/SDK → stages → models. No stage calls host/provider directly, no storage-driver imports outside graph engine. |
| Schema/data | Metamodel owns accepted definitions; evidence owns judgments; generation owns approved manifest; index/files are views | Definition → bundle → source view/Thread → navigation → approval. Versioned readers reject unsupported schemas; never dual-author normative content. |
| Dynamic | Host invokes prepare/submit/next; analysis commands return deterministically | Retry/idempotency is submission digest and run CAS; host owns timing/retries/execution. No background semantic calls. |
| Events/invalidation | Derived reverse dependency index, immutable supersession/activation intent/audit records | Changed inputs invalidate dependent accepted results and complete-set aggregates. Public graph links use EpistemicGraph only; no general event bus required. |
| Deployment | Packaged CLI supports compose/nav schemas; filesystem adapter supports single pointer; generation pins compiler/adapter versions | CLI version/feature check precedes host loading; old clients fail clearly. Package smoke verifies installed bin and schema examples, not source-only imports. |
| Migration | Versioned legacy import and quiescent discovery-root migration | Old direct writers disabled before cutover. Old state preserved; new generations built in shadow; rollback pointer/namespace map retained. |

The principal invariant is single semantic authority plus single activation authority. Support assets and source-specific constraints are required coupling; accidental shared mutable index writes and semantic logic in markdown renderers are removed. All critical references have input identities and stale checks, not merely a path lookup.

## 8. Host invocation contract

### 8.1 Installed seam

Implement the thin commands in the **published** `evolution-lab` bin and `ariadne lab` bridge, not an undocumented source import. `package.json` currently exports only the root package; generated instructions must not deep-import internal TypeScript. The plugin/SDK seam can be added later if a concrete host requires it.

```text
evolution-lab nav open [--generation <id> | --candidate-manifest <path>] --json
evolution-lab nav catalog --generation <id> --json
evolution-lab nav show --generation <id> --skill <id> --json
evolution-lab nav recommend --generation <id> --task <json-file> --json
evolution-lab nav route --generation <id> --task <json-file> --json
evolution-lab nav load --generation <id> --bundle <ref> --bindings <json-file> --json
evolution-lab nav next --generation <id> --request <json-file> --json
```

`nav open` validates manifest/approval/freshness and resolves a **real immutable root**, returning `{generation_id, build_input_roots, manifest_digest, resolved_root, required_cli_features, navigation_schema, eligible_profiles}`. Candidate-manifest mode is for an explicit isolated evaluation root, marks `candidate: true`, and cannot imply approval or activate it. All other nav commands accept `--candidate-manifest <path>` **instead of** `--generation <id>` for that same pilot; its identity is `candidate:<artifact-set-root>` and is kept in pilot cursors/results. Never relabel it as an approved generation or persist a runtime mapping. Sealing later references the exact piloted artifacts and receipt. `nav --help` prints grammar/schema version and feature support. Generated instructions check installed package version/features; if missing, return a concrete availability error and installation requirement to the host instead of inventing a deep import command.

`catalog` exposes accepted capability IDs, dependency/context contracts, modes, task-fit evidence and profiles. Host interpretation maps free text to these capability IDs. Recommendation applies current eligibility, hard incompatibilities and Pareto comparisons; it may return a shortlist or question. No hidden NL semantics occur in the CLI.

### 8.2 Task, cursor, next step and result

`NavigationTask` is `{schema_version, task_id, requirements: CapabilityRequirement[], hard_constraints, host_capabilities, context: ContextPointerBindings, preferred_modes?, operation: recommend|automatic}`. A requirement is `{capability_id, mandatory, applicability_facts}`; pointers include the six current pointer types and content/revision bindings (`TASK_PROMPT`, `DIFF_RANGE`, `PLAN_POINTER`, `TARGET_PATHS`, `WORKTREE_ROOT`, `DOMAIN_CONTEXT`). Unknown capability/field names return validation errors. A git/file pointer records its revision/digest where known; the host is responsible for making the referenced material available and reports updates explicitly.

`HostCursor` is a client-owned immutable envelope containing `{generation_id, task_digest, selected_route_digest, transition_history: StepResult[], context_bindings, authorization_mode}`. It is a request value, not stored by Ariadne. The command may return a suggested next cursor for the host to store; no hidden host progress is inferred from filesystem residue. Multiple occurrences of a recovery phase have distinct occurrence IDs, so a previous success cannot satisfy a new occurrence.

`StepResult` requires `{request_digest, occurrence_id, bundle_instance_ref, loaded_definition_refs, outcome: success|falsified|invariant_breach|needs_decision|unavailable, output_bindings, evidence_refs, host_inspection}`. Required gate results must include the corresponding claim/artifact receipts; a host's unbound boolean is insufficient. The host can honestly report unavailable rather than fabricate success. Its `host_inspection` explains whether the output actually satisfies this step, under the declared trust boundary.

`NextStepRequest = {task, route_ref_or_plan, cursor, last_result?}`. Validate generation/task/route/occurrence identity, every predecessor result, context updates and mode applicability. `NextStepDecision` is one of:

- `step`: exact occurrence/phase/bundle-instance refs, instruction and asset refs with verified resolved paths, typed input bindings, required output/gate claims and `request_digest`.
- `checkpoint`: missing facts, targeted decision or unavailable capability, with allowed continuations. No step executes.
- `complete`: terminal reached, all task coverage/applicable gates satisfied, result references. This is host-reported route completion, not proof of unrelated synthesis quality.
- `no_route` / `stale` / `invalid_result`: explicit gaps, offending references, closest valid capabilities and recovery guidance. Never a partial executable route.

`nav load` resolves a pinned bundle closure, returns its accepted operational body and source delta/mode bindings, records `loaded_definition_refs`, and checks every asset hash. Source facades call this seam with their precompiled bindings, allowing the host to run the common body once per invocation. A missing definition returns an error; original source bytes are not a loader fallback.

### 8.3 Generated navigator recipe and pilot

The generated `SKILL.md` must include a valid example generated from the actual catalog. A schematic host sequence is:

```sh
evolution-lab nav --help
evolution-lab nav open --json
evolution-lab nav catalog --generation '<returned-id>' --json
evolution-lab nav route --generation '<returned-id>' --task /tmp/task.json --json
evolution-lab nav next --generation '<returned-id>' --request /tmp/next-request.json --json
```

Example task/request/result JSON files must have **actual available IDs and full required fields**, rather than the angle-bracket placeholders above. The compiler derives them from one accepted capability/route profile and validates them with the same parser in structural tests. The host writes those files, binds its actual task/context, and stores its own cursor. Recommendation is default; `automatic` requires the host's explicit user authorization and still returns one step at a time. The shell paths are illustrative host-owned files, not Ariadne task state.

The clean-session pilot installs the packaged tarball into an isolated workspace, starts with only generated discovery instructions plus declared host capabilities, invokes the commands, chooses a real supported task, loads the shared bundle, executes/inspects a step, returns its receipt, and obtains the next valid step/recovery/terminal. The host must not consult repository source to discover the API. Also test unavailable binary/old schema, missing context, explicit decision checkpoint, stale generation, forged/wrong occurrence, lost core body and changed asset. The pilot checks no delivery-state file is written under Ariadne storage.

## 9. Activation API and writer guard

Proposed signatures:

```text
sealGeneration(accepted: AcceptedResultSet, artifacts: ArtifactSet[], gates: GateReport): ApprovedGeneration
planActivation(generation: ApprovedGeneration, expectedActive: GenerationRef | null, workspace: WorkspaceInventory): ActivationPlan
activateGeneration(plan: ActivationPlan, fs: QualifiedFilesystemAdapter): Promise<ActivationReceipt>
recoverActivation(intentRef: IntentRef, fs: QualifiedFilesystemAdapter): Promise<ActivationReceipt>
rollbackGeneration(target: ApprovedGeneration, expectedActive: GenerationRef): Promise<ActivationReceipt>
```

Only the generation module may replace the active pointer or materialize approved generation paths. Public `digestDocument`, legacy `resumeAssimilation`, bare `promote`, daemon fast-path and direct index save must have no active-write branch. File writes are limited to analysis staging/CAS, immutable generation materialization and the guarded pointer operation. Architecture tests inspect these allowed writers and exercise each public entrypoint against an active fixture.

`ActivationPlan` binds candidate manifest/approval, expected old pointer, source vector, filesystem capability receipt, namespace passthrough digest, managed-output drift check, required Git policy, intent path and planned commit point. Lock ownership includes process identity; TTL alone does not authorize stealing a lock from a live writer. Recovery inspects owner liveness and durable intent/pointer state. Git operations use explicit paths and plumbing, each under the repository's 30-second timeout, preferably a dedicated index to preserve user staging.

Failure cases distinguish: preparation rejected; required receipt unavailable; namespace drift; base changed; pre-commit-point failure; committed with audit repair pending; rollback committed. A post-rename crash cannot be reported as successful old-state restoration without actually swapping the pointer back. Fault injection covers every write/flush/rename/audit step, two competing activators, a pinned reader, stale cached navigator, symlink escapes, process termination and filesystem capability rejection. Power-loss durability is claimed only to the extent demonstrated by the adapter's actual persistence test.
