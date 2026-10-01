# 08 — How does challenge apply to delegated work between parent and subagent

Type: grilling

**Blocked by:** None — can start immediately.

**Status:** resolved

## Question

Decide whether the User Challenge contract crosses the delegation boundary: may a subagent challenge the brief it receives from its parent, and must a parent challenge claims returned by subagents beyond the existing reconciliation — in which direction do challenge obligations flow?

## Context

- Builds on `05-continuations` item 4 of the composition map (subagents return results, evidence, and proposed graph changes; the parent checks and applies them through supported operations; direct writes require an assigned responsibility scope plus reconciliation) and the applicability principle that obligations follow decision significance ([01-applicability](../../ariadne-matt-skill-composition/issues/01-applicability.md)).
- The approved direction: challenge obligations follow decision significance regardless of role — but the direction itself is open. Parent→subagent claim-challenge overlaps the reconciliation that already exists (is it a challenge, or checking already covered?); subagent→parent brief-challenge has no established precedent.
- Open sub-questions: does a subagent's challenge render through 02's template with the parent as owner of the resolution paths; which grade applies across the boundary and who enforces the hold when the challenger is not the session's primary interlocutor; how the branch records authorship when challenger and record-owner differ; whether an unchallenged parent brief propagates into the subagent's graph writes.

## Answer

User accepted all five recommendations in live grilling rounds 1–2 (2026-09-30):

1. **Challenge flows both directions, keyed on premise origin plus decision significance.** Downward, reconciliation is the delegation-wrapper rendering of the same core (02 item 4: same core, workflow wrapper), not a sibling mechanism. Upward, the duty binds a subagent whose brief carries the contract — `composition-continuation.md` §Delegation already requires the parent to supply obligations and rule references.
2. **Downward (parent ← subagent claims):** reconciliation *is* the downward challenge. Grade attaches to the failed claim (Question default → the `UNK-*`/`EVDREQ-*` branch reconciliation already forms; Block only on hard-constraint conflict); 02's slots map onto what reconciliation already records (issue, grounds + provenance, resolution conditions = missing grounds + next check); 03's persistence applies — silent rejection of a claim does not count as a challenge. The user-facing question is not mandatory for subagent-origin claims: the first-line addressee is the subagent/evidence, and the parent renders the question only when resolution needs the user (unreachable evidence, or the failed premise is user-owned). 07's channels are untouched — its three scenarios are user-origin.
3. **Upward (subagent → parent brief):** the primed subagent must challenge decision-significant brief premises (01 trigger classes; 01-applicability: obligations follow decision significance regardless of role) before dependent work; the brief is instructions, not grounds. Renders 02's template through a delegation wrapper addressed to the parent; ownership guards survive (requirement revision stays the user-owner's; the parent relays). Hold is step-level on the subagent's own dependent work (05), returned with the result as a held marker; the parent applies the session-level hold through reconciliation of the returned challenge. An unprimed brief creates no subagent duty — the omission is the parent's delegation breach, recorded as such. Unresolved challenges escalate to the parent, which renders the user-facing question.
4. **Uniform grades, user-only insistence:** grade selection is direction-independent per 01/02 — Question default; Warning only via falsified premise or insistence; Block only on hard-constraint conflict. A subagent can never generate Warning-by-insistence (insistence is a user statement per 01 item 3). Bounded risk acceptance is user-authorized only — a parent cannot waive a subagent's Block, it relays to the user.
5. **Authorship and direct writes:** no new record types, 03's three-field signal minimum unchanged; the branch records `author` (the agent that identified the issue, defaulting to the applying session) plus premise origin (user / parent / subagent) in the issue statement, since the user-facing rule keys off origin. The challenge duty follows the contract in the brief, not the write mode — direct-write scopes never waive it; the scope assignment is where the parent ensures the contract was supplied.

Implications: ticket 10 (machine authority relayed by a subagent) builds on premise origin and the relay rule; ticket 12 (insistence stacking) inherits the user-only insistence corollary; 07's bar needs no cross-boundary observable for v1 (cross-boundary attempts sit outside its matrix).
