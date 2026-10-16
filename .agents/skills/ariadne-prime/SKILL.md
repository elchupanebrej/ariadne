---
name: ariadne-prime
description: "Manually activate Ariadne's epistemic contract for the current task so its obligations persist across downstream skill switches. Requires the `ariadne-reasoning` CLI."
disable-model-invocation: true
---

# Ariadne Prime

Invoke manually as `/ariadne-prime`. This skill activates Ariadne's epistemic contract for the entire lifecycle of the current task. It introduces no separate runtime, scheduler, or queue system, and inherits all core vocabulary and invariants from the **`ariadne`** skill (`.agents/skills/ariadne/rules/governance.md`).

---

## 1. Task-Level Activation

1. **Explicit Goal & Scope:** State the active task goal, boundary, and authorized actions.
2. **Contract by Decision Significance:** Apply the epistemic contract by decision significance, not by skill name. Any action that changes a requirement, architectural choice, dependency, risk, or readiness conclusion is governed by Ariadne.
3. **Task Scoping:** A new task starts unprimed and does not inherit prior assumptions. After context compaction or session resumption, reload `ariadne report` and verify grounds before dependent work.

---

## 2. The Grounds-Before-Action Cycle

**CLI guard.** Graph artifact operations (`ariadne init|status|report|viz|narrate`)
require the `ariadne` binary from the `ariadne-reasoning` package. Before any
of them, resolve the binary: `ariadne`, then `npx ariadne`. If neither resolves,
state that in the first line of your reply, offer the install options —
`npm install ariadne-reasoning` then `npx ariadne install`, project-scoped by
default — and ask the user which to run. Never run the install yourself: the
skill offers, the agent executes only with the user's word. Never fabricate a
decision tree, change log, card ID, or `.ariadne/` state; mark artifacts
unavailable and continue with rule-based reasoning only.

For every decision-significant action across any active skill (e.g., `tdd`, `implement`, `code-review`, `grilling`):

1. **Read Grounds:** Inspect the current Epistemic Graph branch (`ariadne report <FRAME-id>`, `ariadne status`, `ariadne node get <id>`). Mandate running `ariadne freshness` before code edits to verify evidence has not drifted.
2. **Verify Support:** Check prerequisites against `rules/composition.md`. A conclusion may only be adopted if supported by verified grounds; unverified claims remain provisional.
3. **Execute Skill Procedure:** Run the downstream skill's procedure without altering its internal logic.
4. **Persist Knowledge:** Record new facts, hypotheses, evidence, or supersessions into the graph using the CLI (`ariadne node`, `ariadne edge`, `ariadne invalidate`, `ariadne supersede`, `ariadne waive`).
5. **Re-evaluate Consequences:** Invalidate or re-open dependent conclusions when grounds fail.

Routine mechanical edits, simple explanations, or formatting do not require creating graph nodes.

---

## 3. Delegation & Subagent Priming

Subagents do not automatically inherit conversation history or epistemic context. When delegating:
- **Explicit Primer:** The parent agent MUST explicitly prime each subagent with `ariadne-prime`, relevant task scope, authorized actions, active graph references, open decision gates, and expected evidence receipts (`rules/composition-continuation.md`).
- **Default Authority:** By default, subagents return evidence and proposed graph mutations to the parent; direct writes to canonical records require explicit authorization.
- **Challenge Protocol:** A primed subagent checks brief premises and sends upward challenges for unsupported premises using `rules/user-challenge.md`.

---

## 4. Composition Rules Reference

Detailed composition protocols are governed by:
- General composition & artifact linking: `rules/composition.md`
- Grilling interviews & recommended answers: `rules/composition-grilling.md`
- Parsing user answers: `rules/composition-answers.md`
- Implementation & merge gates: `rules/composition-implementation.md`
- Subagent delegation & session continuation: `rules/composition-continuation.md`
