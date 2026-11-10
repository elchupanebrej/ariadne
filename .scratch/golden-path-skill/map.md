# Golden Path Skill: Wayfinding Map

Labels: wayfinder:map

## Destination

A shipped `ariadne-thread` skill that drives the Metis composition pipeline to Ariadne's Thread, fully aligned with the post-migration `ariadne metis` command surface, packaged in the canonical bundle inventory, and discoverable via the Ariadne router.

## Notes

- Domain: Ariadne epistemic reasoning framework, Metis knowledge substrate, CLI tooling, and agent skills.
- Upstream constraint: `.scratch/framework-naming-audit/spec.md` (post-migration command surface: single binary `ariadne`, operational commands under `ariadne metis compose` and `ariadne metis nav`, unified storage root `.ariadne/metis/`).
- Primary context: `.scratch/golden-path-skill/handoff.md`.
- Canonical skill name: `ariadne-thread` (locked in Ticket 01).
- Two-Tier Demarcation Principle: "Mythology is for skills, operational level is for CLI."
- Verification contract: Any changes under `src/` require `npx tsc -p tsconfig.build.json --noEmit` and `npm run test:arch`.
- Git on 9p mount: Never run porcelain commands (`git status`, un-cached `git diff`, `git commit`). Use plumbing commands (`git diff-tree`, `git ls-files -s`, `git cat-file`).
- Skills: Consult `domain-modeling`, `grilling`, `ask-format`, `writing-for-agents`, and `code-review`.

## Decisions so far

<!-- the index: one line per closed ticket, enough to judge relevance, then zoom the link for the detail the ticket holds -->

- [Skill Identity and Router Placement](issues/01-skill-identity-and-router-placement.md) — Named the skill `ariadne-thread`, defined its frontmatter description for assimilating corpora into Ariadne's Thread v3, and specified its router entry in `.agents/skills/ariadne/SKILL.md`.
- [External Semantic Judgment Protocol](issues/02-external-semantic-judgment-protocol.md) — Structured `SKILL.md` to embed valid JSON templates for stages S01–S04 & S07–S09, cite `tests/metis/composition-*.test.ts` for deep edge cases, and enforce a 3-point pre-flight validation checklist.
- [Post-Migration Command Surface and Storage Invariants](issues/03-post-migration-command-surface-and-storage.md) — Confirmed post-migration `ariadne metis compose` (18 actions) and `nav` (11 actions) grammar, verified `.ariadne/metis/` storage layout, and documented candidate compile isolation gates.
- [Source-Fidelity and Comparative Trials Execution Model](issues/04-source-fidelity-and-comparative-trials-execution.md) — Established dual-tier trial execution: primary subagent delegation with fallback to `/tmp/ariadne-trials/` scratch workspaces, 15s timeouts, and 9p git porcelain guardrails.
- [Workflow Selection and HITL Escalation Protocol](issues/05-workflow-selection-and-hitl-escalation.md) — Mandated autonomous `select_default` only under strict Pareto dominance, and enforced interactive HITL escalation via `request_product_decision` when Pareto trade-offs conflict.
- [Seal Prerequisites, Approval Policy, and Workspace Activation](issues/06-seal-approval-policy-and-activation.md) — Documented programmatic S11 approval policy runner pattern, `SealInput` schema requirements, atomic view symlink activation architecture, and `--git-policy not-required` safety on 9p mounts.
- [Packaging, Distribution, and Automated Verification Contract](issues/07-packaging-distribution-and-verification-contract.md) — Codified `SKILL_BUNDLE` registration, router table addition, and the mandatory 3-gate verification gauntlet (`bundle-inventory`, `typecheck:src`, `test:arch`).
- [Register Skill Bundle Inventory and Router](issues/08-register-skill-bundle-and-router.md) — Registered `ariadne-thread` in `src/skills/skill-bundle.ts:SKILL_BUNDLE`, `package.json:files`, and `.agents/skills/ariadne/SKILL.md`.
- [Author Ariadne-Thread Canonical Playbook](issues/09-author-ariadne-thread-playbook.md) — Authored and published `.agents/skills/ariadne-thread/SKILL.md` as an executable operational playbook for Metis coordinator stages S00–S12.
- [Verify Bundle and Architecture Invariants](issues/10-verify-bundle-and-architecture-invariants.md) — Verified green across `installable-skills-10-bundle-inventory.test.ts`, `tsc -p tsconfig.build.json`, and `tests/architecture/`.

## Specification

Delivered in [Specification: `ariadne-thread` Skill](spec.md) and verified across implementation tickets `08`–`10`.

## Not yet specified

<!-- Fog of war: in-scope fog you can't ticket yet; graduates as the frontier advances -->

_None: all decisions and implementation tickets are resolved._

## Out of scope

<!-- Work ruled beyond the destination; closed, never graduates -->

- Embedding an LLM judge or agent directly into the `ariadne` CLI binary (coordinator remains strictly deterministic).
- Modifying underlying Metis composition algorithms, AST extractors, or CAS storage engine.
- Re-architecting framework naming or CLI command hierarchy (settled upstream in `.scratch/framework-naming-audit/spec.md`).
- Creating a graphical or web-based UI for pipeline visualization.
