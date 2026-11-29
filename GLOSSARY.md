# Ariadne Epistemic Graph

Ariadne is an epistemic graph and reasoning layer for engineering uncertainty,
causal hypotheses, contradictions, evidence, and decisions. Its vocabulary
keeps that graph separate from the host that plans and executes work.

## Language

### Release Compatibility

**Release Compatibility Contract**:
The explicit allowlist of installed Ariadne interfaces whose names, behavior, data shapes, and error semantics are protected by Semantic Versioning; source reachability and undocumented exports do not create the contract.
_Avoid_: Package surface, accidental API, all exported code

**Skill Bundle**:
The fixed installable unit: the complete set of Ariadne's own skills shipped with a CLI release, installed all-or-nothing. External skills detected in a target are never part of it and are never modified.
_Avoid_: partial skill subsets, loose skill directories in the repo

### Boundaries & Trust

**Epistemic Focus Boundary**:
The product boundary under which Ariadne owns the validity of an Epistemic
Graph and only the operational seam required to preserve, project, or validate
that graph; its host owns task management, workflow execution, sessions,
permissions, retries, compaction, snapshots, and general-purpose memory.
_Avoid_: Agent runtime, workflow engine, task manager, general memory system

**Trusted-Host Model**:
Ariadne runs with the invoking host's permissions and protects its own invariants and designated filesystem boundaries; it is not a sandbox.
_Avoid_: sandboxed runtime, isolated execution

**Explicit Command**:
A command and argument vector supplied by the user or an owning integration for host execution; imported content never gains command authority.
_Avoid_: imported command, implicit command

**Imported Artifact**:
External file content ingested as data into Ariadne; it cannot execute, escape designated paths, or bypass validation.
_Avoid_: trusted input, executable input

**External Skill**:
A third-party skill present in a target or repository that Ariadne detects but does not own; its name and content stay under their author's control and Ariadne never renames, edits, or ships it.
_Avoid_: bundled skill, managed skill, vendored skill

**Containment Boundary**:
A canonical filesystem root within which Ariadne may access a designated artifact; resolved paths outside it, including symlink escapes, are rejected.
_Avoid_: path-prefix check

**Storage Root**:
The caller-designated directory containing Ariadne's persisted graph, state, and derived artifacts.
_Avoid_: workspace root, database directory

**Canonical Record**:
A validated durable record whose history determines a domain state and is never reconstructed from a derived projection.
_Avoid_: source of truth, cache, snapshot

**Derived Projection**:
A rebuildable representation of canonical records for reading or interoperability; it cannot authorize replacement of canonical history.
_Avoid_: replica, shadow state, source record

**Decision/Support Delta**:
A deterministic, read-only derived projection comparing two explicit points in canonical graph history that isolates changes to evidence, support relations, decision lifecycles, and affected downstream obligations without storing review workflow state.
_Avoid_: git diff, file diff, review log, mutation script

**Validated Learning Projection**:
A deterministic, read-only derived projection over one explicit FRAME root that exports each live supported decision as a lesson with canonical pointers to its evidence, source freshness, and invalidation state, without storing retrieval state or authorizing a decision.
_Avoid_: lesson store, chat memory, knowledge base, second source of truth

**Test Seam**:
The sanctioned public surface of the Epistemic Graph Engine through which tests establish Canonical Records and observe Derived Projections; it introduces no test-only seeding surface.
_Avoid_: seeding API, storage internals, private fixture writer

**Persisted-Format Version**:
The compatibility identity of a stored authority or derived projection, independent of package and Merge Protocol versions; it determines whether data may be read, migrated, or rejected.
_Avoid_: package version, release version, merge protocol version

**Persisted-Format Migration**:
A verified conversion that preserves canonical records and domain meaning while producing a supported persisted representation; it does not change ownership or history.
_Avoid_: data rewrite, silent upgrade, projection refresh

**Managed File**:
An artifact whose path and format are owned by Ariadne or an explicitly enabled adapter, and which may be replaced only by that owner's documented operation.
_Avoid_: arbitrary output file, user file

**Security Contract**:
The explicit boundary of Ariadne's integrity, validation, containment, and fail-closed guarantees, together with the host capabilities and adversarial conditions it does not claim to control.
_Avoid_: security posture, sandbox promise

### Epistemic Foundations & Provenance

**Epistemic State**:
The explicit status of whether an engineering claim, invariant, or mechanism is backed by empirical proof, deductive derivation, or unverified assumptions.
_Avoid_: Confidence score, belief state, agent feeling, certainty level

**Provenance Lattice**:
The formal partial order ($\mathbf{U} \sqsubset \mathbf{A} \sqsubset \mathbf{P} \sqsubset \mathbf{D} \sqsubset \mathbf{M} \sqsubset \mathbf{F} \sqsubset \mathbf{L}$) establishing the evidentiary rigor and derivation validity of every claim in the problem model.
_Avoid_: Trust score, verification rank, priority scale

**Weakest-Precondition Rule**:
The logical rule dictating that a deduction is only as valid as the least certain premise in its antecedent chain.
_Avoid_: Error propagation, pessimistic rating, cascade degradation

**Transitive Invalidation**:
The automatic propagation of invalidation down the epistemic dependency graph when a foundational assumption or causal hypothesis is falsified by empirical evidence.
_Avoid_: Cascade failure, ripple delete, cache purge

**Epistemic Overlay**:
A typed metadata graph attached to tasks and plans that tracks claims, hypotheses, evidence, and invalidation rules without taking over task management.
_Avoid_: State machine, ticket wrapper, meta-plan

**Epistemic Graph Engine**:
The deep domain module that encapsulates graph mutation invariants, deductive DAG integrity, canonical graph-record commits, rebuildable projections, and transitive invalidation cascade behind a unified interface.
_Avoid_: Graph database, storage helper, JSONL writer, repo wrapper

**Branch Epistemic Model**:
The materialized Epistemic Graph associated with one Git revision. It excludes derived projections, reports, and operational artifacts.
_Avoid_: Ariadne directory, branch state, model files

**Epistemic Merge Divergence**:
A successful three-way combination in which incompatible branch knowledge remains unresolved while the active Epistemic Graph stays valid.
_Avoid_: Git conflict, failed merge, textual conflict

**Clean Epistemic Merge**:
A valid three-way combination in which explicit identity and topology rules detect no Merge Contradiction. It does not prove arbitrary semantic agreement between different node identities.
_Avoid_: Converged model, proven agreement, identical branches

**Merge Contradiction**:
An epistemic contradiction that preserves incompatible materialized branch variants and their common-ancestor context until reconciliation selects or synthesizes a canonical value.
_Avoid_: Conflict marker, merge error, winning branch

**Causal Quarantine**:
The branch-local materialized changes withheld from the active graph because they transitively depend on a Merge Contradiction through causal graph relations.
_Avoid_: Deletion, rollback, connected component

**Decision Scope**:
A stable identity for the policy or question settled by a decision across Branch Epistemic Models.
_Avoid_: Node ID, title, universal semantic key

**Merge Reconciliation**:
The append-only resolution of a Merge Contradiction into canonical graph values under the authority required by the affected node types.
_Avoid_: Git conflict resolution, branch selection, history rewrite

**Merge Receipt**:
The structured, non-normative result of one three-way merge attempt, including its outcome, detection coverage, input digests, diagnostics, and output digest.
_Avoid_: Merge Contradiction, graph history, merge ledger

**Merge Protocol Version**:
The compatibility identity of three-way merge semantics, Merge Contradiction payloads, and Merge Receipts, versioned independently from the Ariadne package.
_Avoid_: Package version, graph schema version, latest driver

**Post-Merge Verification Requirement**:
A Merge Receipt signal that repository changes may have made existing evidence stale and require explicit verification because no precise revision binding is available.
_Avoid_: Automatic invalidation, provenance downgrade, failed merge


**Methodological Guide**:
A normative guide that connects rationale, executable rules, a learning path, verification, and lifecycle governance for one method.
_Avoid_: Skill, harness, documentation bundle

**Method Contract**:
The compact, versioned, executable source of normative method rules referenced by the methodological guide, teaching skills, and orchestration harness.
_Avoid_: Book, runtime code, copied skill instructions

**Teaching Skill**:
An agent instruction entry point that reloads a method's triggers, rules, worked example, and artifact contract for a fresh session.
_Avoid_: Methodological guide, orchestration harness, runtime

**Orchestration Harness**:
A narrow host-neutral hand-off used only when a fresh session must continue
validating or projecting the Epistemic Graph from repository-visible owner
receipts; workflow semantics, human decisions, and host permissions remain with
their existing owners. A dedicated runtime is only one candidate implementation.
_Avoid_: Ariadne, teaching skill, methodology, wrapper, necessarily a separate process

**Orchestration Kernel**:
The optional, deletable executable component that atomically persists pointer-only Orchestration Attempts when a thinner host path cannot satisfy the Orchestration Harness contract.
_Avoid_: Standalone runtime service, AriadneHarnessController, mandatory product

**Clean-Session Run**:
An evaluation attempt started without prior author or session context, using only declared pinned inputs and whitelisted capabilities recorded in an auditable input manifest.
_Avoid_: Fresh-agent test, blank session, clean slate

**Tested Release Bundle**:
An immutable, non-normative compatibility snapshot that pins one owner-published version and digest for every required component together with the evidence that the combination passed.
_Avoid_: Release train, source of truth, compatibility range, latest version

**Change Impact Receipt**:
An owner-issued statement of which published surface changed, which consumers are affected, and which new-version or compatibility evidence each affected owner must return before bundle publication.
_Avoid_: Changelog, global rebuild request, inferred dependency update

**Orchestration Attempt**:
The harness-owned lifecycle record for one pinned continuation, containing only generic status, version pins, cursors, counters, and owner pointers.
_Avoid_: Workflow, agent session, task, transaction

**Dispatch Intent**:
The durable orchestration event recorded before one owner operation is invoked, binding the attempt revision, opaque step, inputs, authorization, idempotency key, and replay budget.
_Avoid_: Tool call, permission grant, completed effect

**Owner Effect Receipt**:
An owner-issued pointer that authoritatively classifies an invoked operation as committed, no-effect, or ambiguous without copying owner state into the harness.
_Avoid_: Harness inference, rollback record, success log

**Replay Declaration**:
An owner-issued, operation-specific statement permitting another dispatch under a stable idempotency key, finite budget, and deadline.
_Avoid_: Automatic retry policy, generic idempotency flag

**Pending Action**:
A pointer-only statement of the authority, evidence, action, and resume predicate required before a waiting orchestration attempt may advance.
_Avoid_: Human answer, escalation workflow, harness-owned approval

**Staged Self-Application**:
A versioned bootstrap in which methodology authoring creates harness authoring, harness authoring specifies the runtime, and the runtime reapplies the method to itself before a fixed-point check.
_Avoid_: Mutual runtime recursion, circular validation, self-proof

**Decision-Significant Unknown**:
An unverified fact or missing measurement whose empirical outcome can alter the choice of candidate mechanism or invalidate an entire architectural path.
_Avoid_: Open question, research topic, todo item

**Falsification**:
The empirical demonstration that a causal hypothesis, assumption, or candidate mechanism fails an observed invariant or executable test.
_Avoid_: Disproof, bug finding, failure, rejection

**Waiver**:
The decision-based closure of a Decision-Significant Unknown that a decision made moot; the unknown is not resolved, and no evidence is implied. Recorded as the `WAIVED` status with a `waived_by` reference to the closing decision.
_Avoid_: Resolution, resolve, decision closure

**Supersession**:
The replacement of one decision by a later decision settling the same question, recorded as a `supersedes` edge plus the `SUPERSEDED` status with a `superseded_by` reference; superseded decisions stay in history.
_Avoid_: Invalidation, replacement, deletion

**Evidentiary Re-open**:
The automatic return to the frontier of waived or superseded nodes whose closing decision was re-opened by a falsification cascade; a live superseding decision does not unwind the chain.
_Avoid_: Revert, undo, reopen by default

**User Challenge**:
The explicit questioning of a user request whose premises, constraints, or methods are unsupported or inconsistent, signaled before dependent work proceeds.
_Avoid_: clarification branch, manufactured agreement

**Challenge Wrapper**:
The workflow-specific rendering adapter that surfaces the core User Challenge template and grades through the native interaction and artifact channels of a host workflow (such as teaching records, authoring drafting summaries, or wizard step prompts) without altering underlying triggers or ownership rules.
_Avoid_: bespoke exception, custom handler, ad-hoc bypass

### Problem Modeling & Contradictions

**Frame**:
The `FRAME-*` problem card stating a technology-agnostic behavioral requirement, explicitly separated from any proposed mechanism; it anchors the epistemic graph that answers it.
_Avoid_: Root node, task, epic, problem ticket, spec

**Problem State Tuple ($\mathcal{S}_t$)**:
The formal representation of an engineering problem at time $t$, composed of Behavioral Requirements, Invariants, Contradictions, Candidate Mechanisms, and the Epistemic Graph ($\langle \mathcal{B}_t, \mathcal{I}_t, \mathcal{C}_t, \mathcal{M}_t, \mathcal{E}_t \rangle$).
_Avoid_: Task state, ticket context, problem description

**Technical Contradiction**:
A trade-off where improving one system parameter or quality metric intrinsically degrades another under the existing architecture.
_Avoid_: Trade-off, dilemma, engineering friction, compromise

**Physical Contradiction**:
A state where a single software component, parameter, or boundary must simultaneously exhibit mutually exclusive properties to satisfy conflicting demands.
_Avoid_: Paradox, impossible requirement, race condition

**Separation Principles**:
The four software-adapted inventive principles (separation in time, in data/state ownership, in operating conditions/modes, and across system boundaries) used to eliminate contradictions without compromise.
_Avoid_: Compromise tuning, trade-off balancing, weighted scoring

**Multi-Screen Scheme (System Operator)**:
A 9-box thinking model that contextualizes a software component across three structural levels (Subsystem, System, Supersystem) and three temporal horizons (Past, Present, Future).
_Avoid_: Architecture diagram, 3x3 matrix, timeline

**Causal Hypothesis**:
A testable, falsifiable proposition explaining the underlying computational mechanism behind a defect, regression, or observed behavior.
_Avoid_: Guess, suspicion, idea, theory

### Inventive Operations & Architecture

**Reasoning Operation**:
One of the nine formal transformations of an engineering problem model derived from systematic inventive thinking for software (frame, diagnose, transform, explore, knowledge, dependencies, dynamics, value, validate).
_Avoid_: Prompt trick, heuristic, reasoning step, workflow phase

**Candidate Mechanism**:
A structurally distinct solution variant that implements a required function using a specific computational mechanism, state ownership model, or system boundary.
_Avoid_: Solution idea, implementation detail, proposal, PR

**Ideality**:
The objective ratio of useful software functions delivered to the sum of harms, resource overheads, and complexity costs ($I = \frac{\sum UF}{\sum H + \sum C}$).
_Avoid_: Efficiency, quality score, goodness, ROI

**Trimming (Component Elimination)**:
The systematic removal of a software component, dependency, or intermediate state by redistributing its essential functions to other existing elements or the runtime environment.
_Avoid_: Dead code removal, refactoring, stripping, deleting

**Anti-System**:
A complementary or adversarial system model configured with the inverse objectives, failure modes, or constraints of the primary system to uncover latent vulnerabilities.
_Avoid_: Chaos tool, stress test, dark mode, shadow system

**Change Radius**:
The maximal set of transitive modules, database schemas, and external contracts affected when modifying a given component.
_Avoid_: Blast radius, impact area, diff size, footprint

### System Dynamics & Empirical Evidence

**Metastable Failure**:
A persistent, self-sustaining degraded state in a distributed system where internal feedback loops (such as retry storms or queue buildup) prevent recovery even after the trigger fault ceases.
_Avoid_: Crash, overload, brownout, outage

**Evidentiary Ladder**:
An ordinal hierarchy of 10 verification rungs (from static plausibility to production observability) ranked strictly by empirical rigor and falsification power.
_Avoid_: Test pyramid, CI pipeline, testing strategy

**Rung Floor**:
The minimum Evidentiary Ladder rung at which a supported Evidence Result may satisfy its Evidence Request; falsification is not rung-gated.
_Avoid_: Quality bar, minimum test level, coverage threshold

**Mutation Score Indicator (MSI)**:
The percentage of synthetically injected code mutations killed by an automated test suite, measuring test falsification efficacy.
_Avoid_: Code coverage, test quality, assertion count

**Evidence Request (`EVDREQ-`)**:
A concrete specification of an automated test, benchmark, trace capture, or repository inspection designed to prove or falsify a specific claim.
_Avoid_: Task, ticket, test ticket, spike request

**Evidence Result (`EVD-`)**:
The empirical outcome of one Evidence Request execution, tied to its claim, method, provenance, environment, validity, and verdict; it supports only claims within its demonstrated scope.
_Avoid_: Test log, benchmark note, result report

**Evidence Request Resolution**:
How an Evidence Request closes: a live Evidence Result that answers it with a falsifying verdict resolves it at any rung, one with a supported verdict only at or above the Rung Floor, and an inconclusive result never does. A live Evidence Result is one that is not tombstoned, invalidated, removed, superseded, waived, stale, falsified, or awaiting revalidation/revaluation (matching `isLiveEvidence` in `src/graph/domain.ts`). Resolution settles the request, not the claim's support.
_Avoid_: Answered, satisfied, fulfilled, covered

**Potentially Stale Support**:
Support whose Evidence Result names a source observed at a revision that differs from the currently observed source revision. The mismatch requires explicit revalidation and does not alone invalidate dependent epistemic state.
_Avoid_: Invalid support, stale decision, current evidence

**Capacity Envelope**:
The declared quantitative boundary of a supported Ariadne workload, including graph entities, canonical events, derived artifacts, concurrency, and captured command output.
_Avoid_: Performance budget, release baseline

**Performance Budget**:
The maximum permitted duration or attributable memory for a workload under a release contract.
_Avoid_: Capacity envelope, test timeout

**Benchmark Corpus**:
A deterministic workload fixture at a declared capacity and seed used to produce comparable Evidence Results.
_Avoid_: Production workload, benchmark result

**High-Water RSS**:
The maximum resident memory reached by the measured process during a workload after the measurement baseline.
_Avoid_: Final RSS, average RSS

**Attributable RSS**:
The valid increase in high-water resident memory attributable to the measured Ariadne process during a workload, excluding its established baseline and unrelated child processes.
_Avoid_: Final RSS, total machine memory, Node heap

**Release Baseline**:
The explicitly approved set of capacity and performance thresholds enforced by a release gate.
_Avoid_: Observed maximum, benchmark result, test timeout

**Rebaseline**:
An explicit decision to change a release baseline after reviewing repeated Evidence Results; it is not automatic threshold drift.
_Avoid_: Threshold tuning, automatic adjustment

### Transition Architecture & Governance

**Transition Architecture (`TRANS-`)**:
The temporary structural mechanisms (dual-writing, feature flags, data migrations, backward compatibility layers) designed to safely bridge current and target systems without service disruption.
_Avoid_: Deployment script, rollout step, release plan

**Expand-Contract Migration**:
A two-phase stateful transition pattern that first expands the schema or contract to support legacy and new formats concurrently, migrates state, and then contracts the system to retire legacy paths.
_Avoid_: Zero-downtime deploy, database patch, migration job

**Adversarial Critique**:
A structured adversarial review of a candidate mechanism that aggressively probes for complexity shifts, hidden mutable states, degraded resilience, or unverified assumptions.
_Avoid_: Code review, peer feedback, second opinion

**Epistemic Degradation Mode**:
Ariadne's capability to adjust its execution rigor across 4 operational modes (A: Full Suite, B: GSD+Ariadne, C: Matt+Ariadne, D: Standalone) based on available host tools without crashing.
_Avoid_: Fallback error, degraded mode, graceful crash

**Epistemic Depth Mode**:
An orthogonal execution parameter (`Fast`, `Standard`, `Deep`) that sets artifact completeness, required candidate mechanism count, and mandatory adversarial critique independent of the host deployment mode.
_Avoid_: Rigor level, detail setting, prompt length, verbosity

**Claim-Class Compatibility Gate**:
A deterministic code gate that enforces a strict mathematical mapping between claim categories and the minimum Evidentiary Ladder rung required to verify or falsify them.
_Avoid_: Test filter, validation check, assertion rule

**Decommissioning Contract**:
The mandatory specification on a transition node (`TRANS-*`) defining its target mechanism, retirement predicate, expiration deadline, and executable cleanup verification test.
_Avoid_: Cleanup ticket, tech debt note, temporary flag

**Ephemeral Role Subagent**:
A short-lived worker agent instantiated on demand with a specialized epistemic role contract (such as Adversarial Reviewer or Spike Investigator) that returns structured graph mutations without polluting permanent tool context.
_Avoid_: Background daemon, permanent subagent, helper bot

**Epistemic Delta Envelope**:
A structured, schema-validated JSON payload (`ariadne-delta`) emitted by subagents to propose atomic graph node creations, edge bindings, or invalidation mutations.
_Avoid_: Agent report, unstructured diff, subagent response

**Operational Notice**:
A structured, non-invasive signal (`NOT-*`) registered in `.planning/ariadne/NOTICES.jsonl` and `STATE.yaml` that alerts external orchestrators (like GSD) to assumption falsifications without mutating historical phase records.
_Avoid_: Error log, plan override, interrupt message

**Transition Lifecycle**:
The 6-state formal progression (`PROPOSED` -> `EXPANDED` -> `DUAL_RUNNING` -> `MIGRATING` -> `CONTRACTED` -> `RETIRED`) strictly governing the creation, verification, and retirement of temporary architectural mechanisms.
_Avoid_: Migration status, release phase, ticket progress

**Separation Diversity Rule**:
The epistemic quality gate requiring that any active technical contradiction be addressed by at least three candidate mechanisms spanning distinct separation principles before locking decisions.
_Avoid_: Multi-solution rule, brainstorming quota, candidate threshold

### Research Reporting

**Card File**:
The persisted markdown document generated from one epistemic graph node, carrying the card's stable project-relative path and a lifecycle status header that survives invalidation and removal.
_Avoid_: Graph dump, invented per-card path, bare card ID

**Decision Tree Report**:
The research outcome artifact rendering the traversal from the framed problem through every graph node to locked decisions, showing edge relations, derived intermediate answers, and links to card files.
A request for a visual rendering produces the HTML projection via `ariadne viz`: a single self-contained zero-JavaScript page with the same trees, provenance coloring, and change log. The embedded text tree remains the canonical in-response artifact.
_Avoid_: ASCII spiral, session transcript, freeform summary

**Decision Change Log**:
The replayable ordered trace of decision-relevant graph events, where each step cites the action taken, the reason recorded on the card, and a link to the card file.
_Avoid_: Commit log, event dump, debug trace

**Deliberative Linearization**:
The deterministic topological projection that sequences an epistemic graph into an ordered progression of deliberation phases (framing, contradictions, candidate exploration, dead ends, empirical evidence, candidate selection, locked decisions, and continuations).
_Avoid_: Story generation, LLM linearization, narrative hallucination, arbitrary ordering

**Narrative Projection**:
A rebuildable sequential representation of epistemic inquiry that exposes both chosen paths and falsified dead ends with their causal rationale; it cannot authorize replacement of canonical history or invoke external generation models.
_Avoid_: Agent autobiography, summary log, execution transcript, chat history

**First-Person Deliberation Trace**:
A structured deliberation step sequence (or its deterministic templated markdown rendering) structured from the perspective of an inquiring agent ("I began with...", "I considered Candidate A, but evidence showed..."), providing an epistemic substrate for host agents without embedding model inference inside Ariadne.
_Avoid_: First-person LLM output, agent diary, freeform narrative

**Continuation**:
The classified next epistemic action for a Frame, or the blocking diagnostic preventing one.
_Avoid_: Next step, todo, action item, progress update

### Framework Decomposition

**Framework Snapshot**:
The declared source contents of a framework fixed at one immutable repository revision.
_Avoid_: Latest checkout, moving branch

**Canonical Component**:
An atomic capability, behavior, constraint, policy, or artifact meaning represented in one canonical basis dimension.
_Avoid_: Source file, arbitrary text chunk

**Semantic Basis**:
A set of canonical components that covers the source meaning while each component contributes meaning not already represented by the others. Independence here is semantic; B1–B9 classify components and do not constitute a numerical vector-space proof.
_Avoid_: B1–B9 taxonomy alone, vector basis

**Semantic Core**:
Canonical components judged to express equivalent meaning across the framework snapshots being decomposed.
_Avoid_: Textual intersection, common filenames

**Source Extension**:
A classified canonical component that adds source meaning not represented in the Semantic Core, remains attributed to its originating framework, and is available for later reuse.
_Avoid_: Unclassified remainder, source file

**Preserved Remainder**:
Source content not yet classified as a canonical component, retained byte-identically with its provenance and source ownership.
_Avoid_: Discarded text, shared extension

**Semantic Round-Trip**:
Reconstructing a framework from the Semantic Core, its own Source Extensions, and its Preserved Remainder, then judging every original skill equivalent in meaning, behavior, and constraints to its reconstruction.
_Avoid_: Byte-for-byte reconstruction, benchmark score

### Skill Synthesis

**Conflict**:
A judged semantic incompatibility between canonical components from different sources. A conflict must be resolved explicitly before the components can be compiled together.
_Avoid_: Collision (legacy synonym for the Stage 6 categories), lexical overlap, textual difference

**Collision**:
The Stage 6 specification v1.0 term for a judged incompatibility. Current contracts use **Conflict**; collision is retained only when referring to the historical four-category vocabulary.
_Avoid_: Using collision as a distinct current concept

**Conflict Judgment**:
The external LLM's structured finding that two or more canonical components are mutually exclusive, including its rationale, evidence references, and uncertainty.
_Avoid_: Heuristic detection, keyword match, priority rule

**Conflict Resolution**:
The external LLM's submitted disposition of a judged conflict — alternative mode, precedence, union, exclusion, or a request for more evidence — which the CLI validates and applies deterministically.
_Avoid_: Arbitration strategy, most-restrictive-wins, automatic tie-break

**Needs Evidence**:
An explicit conflict resolution state recording that the judgment cannot be made from the available evidence. It blocks compilation and leaves the run resumable.
_Avoid_: Unresolved, pending, assumed compatible

**Quarantined Atom**:
A canonical component involved in at least one judged conflict and excluded from shared compilation until an explicit resolution assigns it a mode, precedence, or exclusion.
_Avoid_: Discarded atom, silent omission
