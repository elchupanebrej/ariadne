# Design request: complete shared-core skill synthesis

Work in `/mnt/c/Users/bulky/Projects/ariadne`. Discuss the work with me in Russian; write repository documents in English.

Treat the following as a framework defect requiring an implementation-ready design. This session's deliverable is the architecture and specification for correcting the framework.

## Intended capability

Given two overlapping agent skill frameworks, Ariadne / Evolution Lab must:

1. Pin and inventory both source revisions completely.
2. Extract semantically justified, non-redundant atomic components and assemble reusable micro-skills.
3. Identify a shared canonical core, preserve source extensions, parameterize valid alternative modes, and account for contradictions.
4. Reconstruct each original framework's skills around that same shared substrate, preserving its behavior and constraints, and verify those actual realizations.
5. Generate one universal engineering workflow combining justified strengths from both approaches, with explicit conditional modes/branches where required.
6. Generate a discoverable catalog, Master Path, and a navigator that a fresh host agent can actually invoke and follow.
7. Approve the result through meaningful evidence and activate the complete, reproducible generation atomically.

The acceptance corpus is Matt Pocock skills at `49dd158d1076134a641b33efb035946536778336` and obra/superpowers at `bb92a77741419a4ab5f06e711a283343f1ada0c3`. The pinned sealed snapshots contain 38 and 15 source skills. The capability must generalize to other overlapping frameworks.

## Starting evidence

Read [.scratch/skill-synthesis-defect/diagnosis.md](diagnosis.md) first. It defines R01–R10, the causal hierarchy D00/D01–D25, the differential diagnosis, evidence limitations, and the architectural boundaries.

Read [.scratch/skill-synthesis-defect/module-gaps.md](module-gaps.md) while assigning module responsibilities. It identifies existing functions, disconnected callers, missing capabilities, and the required proof for each defect.

Use these receipts to challenge the diagnosis and check freshness:

- [evidence/probes.json](evidence/probes.json): 12 focused scenarios against current source modules; 10 defect signals, one counterexample to overbroad runner claims, and one API capability boundary.
- [evidence/source-locations.json](evidence/source-locations.json): source hashes and function locations at baseline `dfcf3a755afc5ad37ecf65ad9fe60c09c52be108`.
- [evidence/inventory.json](evidence/inventory.json): pinned source inventories, current representation inconsistencies, and historical artifact limits.
- [diagnostics/reproduce.mjs](diagnostics/reproduce.mjs): executable reproduction. From the repository root:

```sh
rtk proxy node --import tsx .scratch/skill-synthesis-defect/diagnostics/reproduce.mjs --out /tmp/ariadne-shared-core-diagnostic.json
```

Exit `1` reports observed defects; an exception or missing loader is a different failure. Preserve the original receipts and record new observations separately if the checkout has changed.

## Design procedure

1. Re-ground the requirement and diagnosis in current source. Distinguish confirmed mechanisms, old-state migration blockers, and hypotheses. Use `ariadne`, `ariadne-diagnose`, `ariadne-dependencies`, and `graphify` where available and useful. `diagnose-defects` was unavailable in the diagnostic session; it is optional. The existing graphify graph is older than the baseline and lacks navigation modules, so use it only for orientation unless refreshed.
2. Read `CONTEXT.md`, the canonical `.planning/ariadne` branch rooted at `FRAME-modular-skills`, and the relevant accepted ADRs: 0017, 0018, 0025, 0031, 0032, and 0033. Consult the previous assimilation and navigation specifications when resolving precedence or scope conflicts. The navigation compiler assumes an approved substrate/Thread; it cannot supply the missing upstream semantics.
3. Compare materially different ways to connect or consolidate the existing semantic evidence loop, digestion, assimilation, reconstruction, synthesis, and evaluation boundaries. Explain what existing modules can remain and what responsibility moves. Evaluate complexity, identity preservation, source fidelity, complete semantic coverage, resumability, and migration. Record the selected approach with evidence and explicit trade-offs.
4. Specify the full data flow and accepted-result contracts. Every transition needs an owner, immutable input identity, output identity, required evidence, completeness predicate, pending work representation, rejection conditions, resumption protocol, and invalidation rules.
5. Detail module/function changes with proposed signatures or equivalent contract schemas. Cover missing callers and validators as well as algorithms. Give each D01–D25 a disposition and a falsifying acceptance case.
6. Design the acceptance corpus, meaningful evaluations, and migration/activation plan. Use the source-original vs reconstructed-source tracks separately from universal-candidate vs both-baselines quality evaluation.

## Questions the design must settle

- What is the authoritative relationship between a semantic atom, executable micro-skill bundle, source skill realization, macro-workflow, and platform overlay?
- How do existing Canonical IR, Metis records, equivalence classes, source realizations, and Thread share conserved identities instead of independently rendering duplicate source text?
- How is actual common-core reuse proved? How do source-specific behavior, parameters, context contracts, aliases, and support assets survive reconstruction?
- Which external prepare/judge/submit operations are needed for atomization, independence, equivalence, modal composition, workflow proposals, and qualitative evaluation? How is the complete comparison scope accounted for without heuristic semantic exclusion?
- How are incomplete, duplicate, contradictory, stale, or foreign-source judgments rejected or accumulated safely?
- How is a whole universal workflow proposed and validated when phases must be added, removed, combined, or branched? Existing incumbent replacement and hysteresis can be sub-operations.
- What justifies choosing a practice from one source, combining practices, or retaining alternatives? How are missing evidence and incomparable trade-offs represented while providing a coherent default path?
- How do mandatory gates distinguish real execution, structural checks, unavailable runners, failed checks, and justified non-applicability? How are ranks and attestations bound to actual claim/task/rubric/artifact receipts?
- How does a fresh host invoke the generated navigator through a concrete command/tool/SDK seam and report step results while retaining ownership of execution state?
- How are all contributing revisions and judgments bound into one generation identity, invalidated transitively, migrated from old state, and activated/rolled back together?

## Constraints

- Preserve the deterministic CLI / external semantic judge boundary in ADR-0031. The host owns model/provider choice, actual agent execution, task queues, sessions, retries, permissions, and scheduling.
- Treat B1–B9 as semantic categories. Independence and completeness require their own evidence; category labels and file-size limits cannot prove atomicity.
- Preserve original source archives and source-specific semantic fidelity. The executable source projections must demonstrate real reuse of the shared accepted core.
- Use `.agents/skills` as the discovery projection. Native host manifests remain separate overlays requiring a concrete requirement.
- Keep source-fidelity claims, structural conservation, semantic judgments, execution evidence, and universal-workflow quality claims distinct.
- Follow repository tracker, documentation, and Git plumbing conventions. Use appropriate checks for changes; any later `src/` implementation change also requires `npm run test:arch`.

## Deliverables and completion

Write the new design under `.scratch/shared-core-synthesis-redesign/`:

1. `spec.md`: implementation-ready behavior, authority/data model, stage protocol, module contracts, failure semantics, host handoff, evaluation strategy, and migration/rollback.
2. A D01–D25 coverage matrix, either in the spec or a clearly linked supporting document, mapping each defect to its owner, planned contract change, and acceptance oracle.
3. Explicit ADR amendments where the chosen design changes an accepted decision; otherwise identify how the existing decisions are satisfied.
4. Unresolved decisions and the precise evidence or user decision needed to settle them. Resolve repository facts independently; ask me only for genuine product choices that current requirements do not determine.

Completion requires a design covering the whole reusable capability and every defect disposition. Two separately documented source routes, imported intact skills labeled as micro-skills, a copied default Thread, or a hand-authored universal route do not establish that capability. Implementation and ticket execution follow the design session.
