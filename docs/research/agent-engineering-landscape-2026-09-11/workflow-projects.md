# Workflow and specification peers: evidence note

Research date: 2026-09-11 (UTC). Scope: Superpowers, Spec Kit, OpenSpec, BMAD Method, and the current GSD successor. Sources are official repositories, maintained documentation, and selected implementation/skill files. No peer was installed or benchmarked. “Better” below means a documented capability or a reasoned fit for a use case, not measured superiority in completed software tasks.

The Ariadne side uses the capability profile supplied by the parallel repository audit: a host-neutral TypeScript reasoning layer with an append-only graph of claims, evidence, decisions, contradictions, invalidation, deterministic continuation, and fail-closed transition checks. The main report must ground these local capabilities and any claimed gaps in current repository evidence. Persistence, agent portability, and gates alone are not unique to Ariadne.

## Popularity snapshot and canonical repositories

Counts are GitHub's rounded, displayed stars/forks, read on the research date. They indicate accumulated attention, not active usage, retention, quality, or a complete market ranking. Do not combine successor and predecessor stars.

| Project | Official current location | Stars | Forks | Status / relevance |
|---|---|---:|---:|---|
| Superpowers | [obra/superpowers](https://github.com/obra/superpowers) | ~285.2k | ~25.5k | Coding-agent methodology and composable skills; close distribution and workflow peer. |
| Spec Kit | [github/spec-kit](https://github.com/github/spec-kit) | ~135.6k | ~12.2k | Specification workflow plus an extensible intent-driven harness. |
| OpenSpec | [Fission-AI/OpenSpec](https://github.com/Fission-AI/OpenSpec) | ~68.0k | ~4.7k | Change-oriented specifications and deterministic artifact tooling. |
| GSD legacy | [gsd-build/get-shit-done](https://github.com/gsd-build/get-shit-done) | ~64.6k | ~5.5k | **Archived June 26, 2026.** Its README names Open GSD / GSD Core as the continuation. |
| BMAD Method | [bmad-code-org/BMAD-METHOD](https://github.com/bmad-code-org/BMAD-METHOD) | ~52.9k | ~6.0k | Product discovery, specification, architecture, implementation and review workflows. |
| GSD Core | [open-gsd/gsd-core](https://github.com/open-gsd/gsd-core) | ~9.3k | 672 | Active home identified by the legacy repository; phase execution, durable context, verification. |

## Superpowers

**Documented mechanisms.** The verification skill requires a fresh command, complete output inspection, and claim-specific evidence; its examples explicitly distinguish a passing linter from a successful build, and agent-reported success from verified changes. [Verification skill](https://github.com/obra/superpowers/blob/main/skills/verification-before-completion/SKILL.md).

The current implementation skill uses isolated task context, task review covering both specification and code quality, a final whole-branch review, and bounded repair loops. It also keeps a per-plan progress ledger with completed tasks and rulings so compaction does not trigger duplicate execution. Therefore, describing Superpowers as “stateless prompts” would be wrong. [Subagent development skill](https://github.com/obra/superpowers/blob/main/skills/subagent-driven-development/SKILL.md).

The skill-authoring method tests behavior without guidance, then with guidance, uses pressure scenarios, and recommends repeated fresh-context micro-tests with a control condition. This is evidence of an evaluation method, not proof that every published skill passes every scenario. [Skill-authoring source](https://github.com/obra/superpowers/blob/main/skills/writing-skills/SKILL.md).

**Relative strength, inference.** Superpowers offers a more immediately usable end-to-end coding routine and a concrete method for testing whether agent instructions alter behavior. Ariadne's stronger fit is keeping the rationale behind a decision as structured, queryable state across evidence changes; a progress ledger is not the same semantic object as a claim/evidence/contradiction graph. This comparison is about the inspected mechanisms, not an exhaustive absence claim.

**Cheap transfers.** (1) A small, repeated pressure-scenario evaluation set for Ariadne: stale passing evidence, contradictory tool output, and an unverified subagent success report; compare the current skill against a no-skill control. (2) A concise evidence receipt in existing observations/reports: claim, verification command, result, revision, and limitations. Reuse existing evidence fields and fixtures; do not create another ledger or gate system. Inspiration: [verification](https://github.com/obra/superpowers/blob/main/skills/verification-before-completion/SKILL.md), [evaluation method](https://github.com/obra/superpowers/blob/main/skills/writing-skills/SKILL.md).

## Spec Kit

**Documented mechanisms.** The analysis command reads specifications, plans, tasks and a project constitution. It checks duplication, ambiguity, underspecification, constitution conflicts, coverage gaps and cross-artifact inconsistency, then emits stable finding IDs and a requirement-to-task coverage table. Mapping can be inferred from phrases and IDs; this is agent-directed semantic analysis, not a formal proof of coverage. [Actual analysis template](https://github.com/github/spec-kit/blob/main/templates/commands/analyze.md).

Current Spec Kit also executes composable workflows, with steps, human gates and durable run state. A paused or failed workflow resumes at the stopped step, and updated inputs are type-validated. Its current scope is larger than the original Specify → Plan → Tasks → Implement prompt sequence. [Workflow reference](https://github.com/github/spec-kit/blob/main/docs/reference/workflows.md).

**Relative strength, inference.** Spec Kit makes requirements-to-delivery traceability and organization-specific workflow adoption more accessible. Ariadne is more directly shaped around evidentiary validity: what supports a claim, what contradicts it, and what must be reconsidered when its support changes. Exact-step resume in Spec Kit means continuation alone cannot distinguish Ariadne. The interesting distinction is continuation computed from epistemic state versus resuming an execution step.

**Cheap transfers.** (1) Add a compact coverage view using existing identifiers: requirement or decision → supporting observation/witness → next unresolved obligation. (2) Create one integration recipe showing Ariadne producing evidence for Spec Kit's analysis/review step. Start with Markdown and a sample invocation, not a full extension marketplace or workflow DSL. Inspiration: [coverage template](https://github.com/github/spec-kit/blob/main/templates/commands/analyze.md), [extension and preset model](https://github.com/github/spec-kit#-making-spec-kit-your-own-extensions--presets).

## OpenSpec

**Documented mechanisms.** Each change groups its proposal, design, tasks and specification deltas. Deltas identify added, modified and removed requirements, and archived change folders retain their context. This gives reviewers a bounded view of a change instead of forcing them to reconstruct it from a full specification. [Concepts and delta semantics](https://github.com/Fission-AI/OpenSpec/blob/main/docs/concepts.md).

The artifact graph is executable TypeScript. It computes topological order, ready artifacts and unmet dependencies; tied artifacts follow their declaration order. This is a genuine deterministic dependency graph, specifically over artifacts. [ArtifactGraph implementation](https://github.com/Fission-AI/OpenSpec/blob/main/src/core/artifact-graph/graph.ts).

Verification checks completeness, correctness and coherence, but the documented agent workflow explicitly makes verification optional and says it does not block archiving. Incomplete tasks prompt a warning. This should not be generalized to “the CLI does no validation”: the same workflow page distinguishes the validating CLI archive path from the agent-driven workflow. [Workflow semantics](https://github.com/Fission-AI/OpenSpec/blob/main/docs/workflows.md).

**Relative strength, inference.** OpenSpec offers a clearer human review unit for brownfield changes and a simple visible lifecycle. Ariadne has a stronger fit when a decision must remain blocked until specific evidence or contradictions are resolved. OpenSpec's artifact readiness and Ariadne's epistemic readiness answer different questions, so combining them is more plausible than replacing one with the other.

**Cheap transfers.** (1) Render a decision delta from existing journal/history: newly supported claims, invalidated support, changed decisions, newly blocked or cleared gates. (2) Publish a short bridge example mapping an OpenSpec requirement/scenario to an Ariadne claim and witness. Avoid cloning the artifact graph or replacing the repository's existing issue/spec convention. Inspiration: [deltas](https://github.com/Fission-AI/OpenSpec/blob/main/docs/concepts.md), [artifact readiness](https://github.com/Fission-AI/OpenSpec/blob/main/src/core/artifact-graph/graph.ts).

## BMAD Method

**Documented mechanisms.** Current planning guidance sizes work by intent: use only the exploration, research, PRD, architecture or story preparation the unresolved problem needs. It explicitly says obvious low-risk edits need no BMAD process. A coherent outcome may become several implementation sessions with a shared specification and integration checks. [Planning-path guidance](https://docs.bmad-method.org/plan/choose-a-planning-path/).

The unattended worker exposes machine-readable lifecycle state and routes resumed work by status. Its result includes verification, residual risks, and structured deferred findings with evidence. It also documents failures for ambiguous story matches and unrecognized status; a deferred finding is an output for a caller to triage, not automatically a backlog item. [Autonomous worker contract](https://docs.bmad-method.org/build/autonomous-development-loops/).

Project-context maintenance verifies paths and project configuration, preserves existing instructions, records observed pitfalls, and refreshes references after code changes. Its audit is explicitly constrained to reduce or maintain instruction size. [Context maintenance](https://docs.bmad-method.org/existing-codebases/set-and-maintain-project-context/).

**Relative strength, inference.** BMAD packages the human-facing discovery and delivery process more fully, particularly the route from unclear product intent to reviewed stories. It also has durable statuses and blocked outcomes; these are not missing features that Ariadne uniquely supplies. Ariadne's narrower semantic core is more directly reusable for managing conflicting evidence independently of a product-development method.

**Cheap transfers.** (1) A one-page intent-to-example index: unclear requirement, incompatible constraints, failing hypothesis, stale support, risky transition; each row links to an existing Ariadne recipe. (2) A concise deferred-obligation handoff using existing graph IDs, supporting evidence and “what would settle this,” keeping backlog ownership outside the core. Inspiration: [route selection](https://docs.bmad-method.org/plan/choose-a-planning-path/), [structured deferred findings](https://docs.bmad-method.org/build/autonomous-development-loops/).

## GSD / GSD Core

**Documented mechanisms.** The successor combines phase plans, dependency waves, separate execution and verification roles, persistent planning artifacts and user acceptance testing. Its architecture describes context budgeting, requirements/decision coverage gates, source/fact drift checks, locks and a typed state transaction contract. It is incorrect to describe all of GSD as a convention-only prompt layer. Some checks intentionally remain advisory: drift detection errors do not fail phase verification. [Architecture](https://github.com/open-gsd/gsd-core/blob/next/docs/ARCHITECTURE.md).

The verification reference separates file existence, substantive implementation, wiring and functional behavior. Some suggested static checks are heuristics, such as searching for placeholder patterns; their outputs should not be treated as behavioral proof. [Verification patterns](https://github.com/open-gsd/gsd-core/blob/next/gsd-core/references/verification-patterns.md).

The current artifact contract explicitly distinguishes behavior that is present in code but has no exercising test. Such items do not count as verified and route to human verification. It also scopes re-verification: an unrelated newly discovered anti-pattern without deterministic evidence becomes advisory instead of endlessly reopening completed work. [Planning artifact contract](https://github.com/open-gsd/gsd-core/blob/next/docs/reference/planning-artifacts.md).

**Relative strength, inference.** GSD Core provides a much broader operational path from project intent through plan execution, integration checks, acceptance and resume. Ariadne's advantage is focus: one semantic system for claims and their support can be embedded in that workflow without adopting its phase and document model. This is an architectural fit argument, not evidence that Ariadne has more reliable persistence or better concurrency.

**Cheap transfers.** (1) Add the “present, but behavior unverified” distinction to a verification rubric or example using existing Ariadne states; demonstrate that reading code is insufficient evidence for a runtime claim. (2) Scope follow-up validation to changed evidence and affected decisions, and make advisory findings distinct from blockers. First check existing invalidation and continuation behavior; this may require only examples and report labels. Inspiration: [verification contract](https://github.com/open-gsd/gsd-core/blob/next/docs/reference/planning-artifacts.md).

## Prioritization for the main report

These are rough engineering estimates for a maintainer familiar with Ariadne, not measured effort. The parent audit should remove already-implemented ideas before treating this as backlog.

| Candidate | Smallest useful version | Estimate | Evidence of success |
|---|---|---:|---|
| Intent-to-example index (BMAD) | One documentation page linking existing examples | 2–4 hours | A fresh agent selects the right existing route for five concrete tasks. |
| Verification rubric/receipt (Superpowers + GSD) | Existing evidence object plus one worked example and report presentation | 0.5–1 day | The example cannot call static code presence or an old green test fresh behavioral proof. |
| Pressure-scenario evaluation (Superpowers) | Three failure scenarios, repeated with and without current guidance | 1–2 days plus model runtime | Report rates, variance and traces; expose no-effect or regression results as well as improvements. |
| Requirement/evidence coverage view (Spec Kit) | Read-only rendering over existing IDs and edges | 1–2 days | A missing witness and an unsupported decision are visible without manually tracing files. |
| Decision delta / review summary (OpenSpec) | Read-only rendering between existing saved points | 1–2 days | A reviewer sees which support changed and which decisions need reconsideration. |
| One peer integration recipe | One existing workflow consumes an Ariadne result | 0.5–1 day | The peer can resume using the result without maintaining duplicate reasoning state. |

Avoid importing entire orchestration frameworks, building a second task tracker, or claiming a new advantage from generic Markdown persistence. The useful transfer is the smallest human-facing or evaluation layer that makes Ariadne's existing semantics demonstrable.

## Access and confidence notes

- All five official repository pages were accessible, including the explicit GSD migration notice. GitHub pages displayed generic UI loading errors, but README content and rounded popularity counters were readable.
- Some search results were stale: older GSD snippets still show the original active project; BMAD search results reference older installation/workflow structure. Current opened repository/docs pages take precedence.
- The attempted raw GSD `main/gsd-core/references/verification-patterns.md` URL returned a cache-miss error. The same file on the repository's `next` branch was accessible and is the cited source. GSD references in this note describe that current development branch, not a guaranteed released package version.
- An exploratory request for Spec Kit `src/specify_cli/workflow_executor.py` failed. No assertion about that specific implementation file is used; executable-workflow behavior is attributed to the official workflow reference.
- Sources use moving branch URLs. Mechanisms and counts are a dated snapshot, not a reproducible checkout. No primary evidence of comparative task-success rates or costs was obtained.
- No third-party code was copied. Direct reuse would require checking the applicable license and retaining required notices; adopting a behavioral pattern does not require adding the peer as a runtime dependency.
