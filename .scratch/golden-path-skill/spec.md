# Specification: `ariadne-thread` Skill for the Metis Composition Pipeline

Status: resolved
Date: 2026-11-11
Source Wayfinder Map: [.scratch/golden-path-skill/map.md](map.md)
Decisions Resolved: [issues/01](issues/01-skill-identity-and-router-placement.md) through [issues/07](issues/07-packaging-distribution-and-verification-contract.md)

---

## Problem Statement

Autonomous host agents currently have no standardized, executable skill to orchestrate the end-to-end Metis composition pipeline (taking multiple disparate skill groups, agent corpora, or third-party harnesses and synthesizing them into the canonical Ariadne's Thread / Golden Path). Because the Metis CLI is strictly deterministic and contains no embedded LLM, all semantic judgments (atomization, basis audits, shared-core extraction, workflow candidate proposal, Pareto comparative trials, and thread selection) require external structured inputs. Without a dedicated skill, an agent attempting this workflow must re-explore the entire codebase, risks calling outdated pre-migration commands (`evolution-lab`), risks violating 9p mount git constraints, and risks schema rejection during coordinator stage transitions.

## Solution

Create and ship a new canonical skill, `ariadne-thread`, located at `.agents/skills/ariadne-thread/SKILL.md` and packaged in the `ariadne-reasoning` npm bundle. The skill provides an executable, step-by-step operational playbook that drives all Metis composition coordinator stages (`S00` through `S12`), embeds structural JSON schema templates for all external semantic submissions, enforces safe dual-tier trial execution with 9p git guardrails, establishes strict Pareto workflow selection and HITL escalation protocols, provides an S11 approval policy runner, and guides safe atomic workspace activation into the live skill catalog.

## User Stories

1. As an autonomous software engineering agent, I want a single discoverable skill (`ariadne-thread`) in the Ariadne router, so that I can immediately assimilate multiple external skill groups into the project without exploring the codebase from scratch.
2. As an autonomous agent, I want explicit `ariadne metis` command invocations for stages S00 through S12, so that I never invoke retired `evolution-lab` or `ariadne lab` commands.
3. As an autonomous agent, I want embedded JSON skeleton templates for stages S01, S02, S03, S04, S07, S08, and S09 directly inside the skill, so that I can formulate valid typed `WorkSubmission` payloads without tool reading overhead.
4. As an autonomous agent, I want a clear 3-point pre-flight checklist before running `ariadne metis compose submit`, so that I never corrupt coordinator run state with invalid submission schemas.
5. As an autonomous agent, I want exact citations to executable test fixtures in `tests/metis/`, so that I have an authoritative ground truth for complex or deep schema edge cases.
6. As an autonomous agent, I want a dual-tier trial execution model for S06 and S08 (subagent delegation with `/tmp` scratch fallback), so that trial tasks never dirty the active workspace or hang the WSL 9p filesystem.
7. As an autonomous agent, I want strict Pareto dominance criteria for stage S09, so that I only autonomously select a default Thread v3 when empirical trial evidence proves superiority across all profiles without scalar ranking heuristics.
8. As a human engineer, I want the agent to halt and escalate via `request_product_decision` whenever S09 candidates present conflicting trade-offs, so that I retain full control over architectural compromises between execution speed and capability breadth.
9. As an autonomous agent, I want a concrete Node script pattern to configure `stage_roots.S11_policy`, so that I can satisfy seal prerequisites despite the lack of a dedicated CLI subcommand.
10. As an autonomous agent, I want the exact `SealInput` schema specification, so that I can freeze approved generation closures (`generation:<id>`) deterministically.
11. As an autonomous agent, I want `ariadne metis compose activate` instructions specifying `--expected-active` and `--git-policy not-required`, so that skill materialization into `.agents/skills` completes instantaneously via atomic symlink indirection without 9p git porcelain timeouts.
12. As a host agent using the active workspace, I want to query the Golden Path via `ariadne metis nav route` and `nav catalog`, so that I can execute the canonical optimal workflow thread for subsequent user tasks.
13. As a framework maintainer, I want `ariadne-thread` registered in `SKILL_BUNDLE` and `.agents/skills/ariadne/SKILL.md`, so that bundle packaging, npm file lists, and router discovery tests stay completely in sync.

## Implementation Decisions

- **Skill Identity & Demarcation**: In accordance with ADR-0035 and the Two-Tier Demarcation Principle, the operational CLI remains `ariadne metis ...`, while the outcome-oriented cognitive skill is named `ariadne-thread`. It lives at `.agents/skills/ariadne-thread/SKILL.md`.
- **Bundle Manifest Registration**: `ariadne-thread` is registered in `src/skills/skill-bundle.ts:SKILL_BUNDLE`. Package file inclusion in `package.json` and tarball packaging are derived automatically via `bundlePackageFiles`.
- **Router Integration**: Added as sub-skill 10 in Section 1 ("Sub-Skill Router") of `.agents/skills/ariadne/SKILL.md` with explicit trigger definitions for multi-corpus assimilation and Golden Path synthesis.
- **Post-Migration CLI and Storage Alignment**: The playbook targets only canonical post-migration commands (`ariadne metis sync`, `ariadne metis compose <action>`, `ariadne metis nav <action>`) and storage paths under `.ariadne/metis/` (`snapshots/`, `composition/`, `navigation/`, `generations/`). Pre-migration commands from `handoff.md` are completely superseded.
- **Candidate Compilation Isolation**: The playbook enforces that `nav candidate compile` must target a staging directory outside `.agents/skills` (e.g. `/tmp/golden-candidate` or `.ariadne/metis/staging`), preventing `CANDIDATE_ROOT_NOT_ISOLATED` errors.
- **Embedded Schema Templates**: Skeletons for S01 (atomization into B1–B9 basis), S02 (basis audit), S03 (relations/shared-core), S04 (composition plan), S07 (workflow proposals), S08 (trial plans/receipts), and S09 (selection) are embedded with inline annotations.
- **Dual-Tier Trial Execution Model**: S06 and S08 trial executions prioritize subagent delegation (`invoke_subagent`), with fallback to `/tmp/ariadne-trials/<run_id>/` with 15-second process timeouts. Git porcelain commands are forbidden inside trial runs.
- **S09 Selection & HITL Escalation Protocol**: The agent autonomously executes `select_default` only when one candidate strictly Pareto-dominates. If conflicting trade-offs exist, the agent halts, submits `request_product_decision`, and asks the human using an `ask-format` block before resuming.
- **Programmatic S11 Policy Runner**: Documents a self-contained TypeScript/Node script pattern invoking `updateCompositionApprovalPolicy` with the `mandatory-live-evidence-1` schema.
- **S12 Activation Invariant**: Mandates `--expected-active <id|none>` for concurrency safety and `--git-policy not-required` to prevent 9p mount hangs. Documents the underlying symlink indirection architecture (`.ariadne-activation/active-view`).

## Testing Decisions

- **Testing External Behavior**: Tests must verify the public package surface and routing invariants, not internal formatting or prose styling.
- **Bundle Inventory Parity Test**: `tests/e2e/installable-skills-10-bundle-inventory.test.ts` serves as the primary seam, asserting that `ariadne-thread` has valid YAML frontmatter, valid description, router inclusion in `ariadne/SKILL.md`, and tarball manifest alignment.
- **Architecture Invariants Guard**: `tests/architecture/framework-naming-invariants.test.ts` (run via `npm run test:arch`) asserts single-binary, script parity, and absence of legacy `.harness-lab` references.
- **TypeScript Typecheck**: `npm run typecheck:src` ensures zero type regressions in `src/skills/skill-bundle.ts`.
- **Prior Art**: The testing strategy exactly follows the established pattern from preceding skills (`ariadne-narrative`, `ariadne-user-challenge`).

## Out of Scope

- Embedding an LLM agent or prompt-runner inside the `ariadne` CLI binary (CLI coordinator remains strictly deterministic).
- Modifying underlying Metis composition algorithms, AST parsers, or CAS storage engine.
- Re-architecting CLI command hierarchy or framework naming (settled in ADR-0035).
- Building graphical or web-based UI tools for pipeline visualization.
- Modifying external skills (`domain-modeling`, `grilling`, etc.).

## Further Notes

- Execution proceeds via Git plumbing on the 9p mount (`git add <paths>`, `git write-tree`, `git commit-tree`, `git update-ref HEAD`).
- Handoff from wayfinder map: `.scratch/golden-path-skill/map.md` and decision tickets `01` through `07`.
