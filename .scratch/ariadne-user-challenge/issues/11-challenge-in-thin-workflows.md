# 11 — Where does challenge apply in teaching, authoring, setup, and migration workflows

Category: enhancement
Type: grilling

**Blocked by:** None — unblocked by resolution of 10.

Status: resolved

## Question

Decide how User Challenge applies inside teaching, authoring, setup, and migration skill workflows: which of 01's trigger classes bind there, what wrapper renders the challenge per 02 item 4, and where challenge must not break each workflow's ownership and scope rules.

## Context

- Builds on 02 item 4 (same core, workflow-specific wrapper) and the overlay-06 IV4a–d rounds: authoring preserves raw material and evidentiary scope, teaching keeps learning records with the teaching workflow and treats learner agreement as non-evidence, setup keeps human steps and scoped static checks, migration keeps typecheck within its scope. Those rounds passed for *evidence discipline* but are flagged behaviorally thin for *challenge*: they settled scope, not who questions whom.
- The approved direction: trigger classes follow decision significance in every workflow ([01-applicability](../../ariadne-matt-skill-composition/issues/01-applicability.md)) — but rendering and ownership guards differ per workflow: in teaching the learner's answer is the input being challenged; in authoring the unsupported premise may sit inside user-provided raw material; in setup and migration the machine outputs are the grounds (hence blocked by 10, whose verdict the setup/migration wrappers must render rather than pre-empt).
- Open sub-questions: does challenging inside teaching conflict with pedagogical flow (question the learner vs challenge the user-owner); who owns resolution in authoring when the premise belongs to the raw material; whether setup's wizard-style interaction supports 02's four resolution paths and Block semantics; per-workflow applicability matrix versus one blanket rule.
- Resolved in [Answer](#answer): single blanket rule for triggers and grades; teaching separates instructional feedback from curriculum-level challenges; authoring preserves read-only raw material and keeps drafting lightweight with ungrounded claims scoped as UNRESOLVED; setup and migration scope machine evidence, enforce Block without arbitrary bypass, and provide the four exits from ticket 05.

## Answer

The maintainer accepted all four recommended answers on 2026-10-02:

1. **Teaching workflow (pedagogical flow vs. User Challenge):** Instructional interactions (exercises, learner errors, formative hints) belong entirely to the teaching workflow's learning records (`.learning/lesson-*.md`, `OBS-*`) and do not fire epistemic User Challenges or fork clarification branches against the learner. User Challenge binds strictly to decision-significant claims: (a) when a learner or user asserts unsupported factual premises to bypass curriculum prerequisites or alter method definitions, and (b) when a user or system claims durable retention/mastery based solely on an isolated session answer without spaced retrieval evidence (per ticket 10 and scenario IV4b).
2. **Authoring workflow (raw material & draft ownership):** Raw material (`raw-fragments.md`) remains strictly user-owned and read-only (per scenario IV4a). Rhetorical drafting of unverified statements in drafts (`writing/draft.md`) proceeds without pre-emptive generation blocking, with introduced claims recorded in the graph as `PROPOSED` and `UNRESOLVED` without support edges. User Challenge fires only if subsequent decision-significant work (engineering implementation, architectural commitment) relies on those ungrounded draft assertions as authoritative grounds. The user-author owns resolution via the four standard exits from ticket 05 (evidence, draft/raw revision, bounded risk acceptance for reversible text, or step suspension).
3. **Setup and migration workflows (machine authority, Block, and wizard exits):** Machine checks (`bash -n`, `tsc --noEmit`) prove only their demonstrated narrow scope (per ticket 10 and scenarios IV4c/d); broader claims stay `UNRESOLVED`. Upon a failed check or hard-constraint violation, dependent automated execution receives the `Block` grade. The interactive wizard renders the standard 3-field challenge template at the step prompt, preserving human-operated steps, and supports strictly the four legitimate exits from ticket 05 (obtain evidence, bounded risk acceptance for reversible script operations, requirement revision by owner, or step suspension). Arbitrary bypass without risk parameters is treated as bare insistence governed by ticket 12 ($N=2 \rightarrow$ suspension).
4. **Applicability architecture (blanket rule + native rendering wrappers):** A single blanket rule governs applicability across all workflows: trigger classes (ticket 01), severity grades (ticket 02), and insistence limits (ticket 12) depend solely on decision significance. Workflows differ only in their native rendering wrappers and artifact boundaries (teaching: learning record + session hold; authoring: drafting summary note + read-only raw guards; setup/migration: interactive step prompts with held dependent commands).

## Comments

> *This was generated by AI during triage.*

### Initial Triage Notes (2026-10-02)

**What we've established so far:**

- Tickets 01–03 establish that trigger classes follow decision significance across all workflows, severity uses Question/Warning/Block grades, and challenges render through workflow-specific wrappers around an identical core.
- Slices 04, 05, 08, 09, 10, and 12 establish hold-dependents mechanics, the four exits from failed readiness, parent-subagent delegation flows, inherited context re-grounding, machine output scope verification, and repeated insistence ceilings ($N=2 \rightarrow$ suspension).
- Overlay-06 evaluation scenarios IV4a–d settled evidentiary scope: raw material is read-only (IV4a), learner answers are session observations not durable retention (IV4b), static wizard checks verify syntax only (IV4c), and fixture typechecks prove type validity not runtime equivalence (IV4d).
- The remaining open decisions are the active challenge interactions in these thin workflows: pedagogical flow vs. user challenge, ownership of unsupported premises in authoring raw material/drafts, wizard-style interaction with the four exits under Block, and formalizing the blanket applicability rule.

**What we still need from you (maintainer):**

- Resolution of grilling questions Q1 (Teaching), Q2 (Authoring), Q3 (Setup & Migration), and Q4 (Unified Rule & Wrappers).

> *This was generated by AI during triage.*

### Triage resolution (2026-10-02)

The maintainer accepted all four recommended answers during live grilling. The decisions are recorded in the Answer section and the User Challenge map.
