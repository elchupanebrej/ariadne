# 02: Clarification Branch Persistence and Insistence Stacking

**What to build:** The graph persistence mechanics and repeated insistence handling for User Challenge. Every fired challenge persists as a canonical clarification branch (`UNK-*`/`EVDREQ-*` for missing grounds or `CTR-*` for conflicts) with the 3-field signal minimum, origin metadata, and lifecycle rules. Repeated user insistence ("just do it") is recorded as chained `OBS-*` observations with `depth: N` metadata, caps at `Warning`, and triggers step-level suspension after $N=2$ repetitions without infinite cycling.

**Blocked by:** 01: Core User Challenge Contract, Template, and Severity Grading.

Status: resolved

## Acceptance criteria

- [x] Every fired challenge creates or links to a persistent clarification branch in the Epistemic Graph (`UNK-*`/`EVDREQ-*` for missing grounds; `CTR-*` for constraint contradictions).
- [x] Clarification branches enforce the 3-field signal minimum: issue statement, cited grounds with provenance, and explicit resolution conditions.
- [x] Hold scope is derived dynamically through graph dependency edges (`depends_on`); static hardcoded hold lists are prohibited.
- [x] Branch metadata records the identifying `author` and premise origin (`user`, `parent`, or `subagent`) to enable origin-keyed downstream challenge rules.
- [x] Branch resolution lifecycle is defined: resolved branches persist in history with the chosen resolution path recorded in node payload; re-opening requires empirical falsification, explicit requirement revision, or failed conditions, accompanied by a semantic version bump.
- [x] Bare user insistence ("just do it", "do not check") is classified as an observation (`OBS-*`) that escalates severity to `Warning` but clears neither invalidation nor `Block`.
- [x] The escalation ceiling is enforced: repeated insistence on unsupported premises or missing evidence caps at `Warning` and never escalates to `Block` (which remains reserved strictly for hard-constraint conflicts).
- [x] An insistence threshold of $N=2$ is implemented: after two consecutive bare insistences, the agent suspends the dependent ungrounded action at the step level, restates the four valid exits, and stops looping.
- [x] Stacking representation records repetitions in breadth with depth metadata: each insistence links an `OBS-*` statement to the clarification branch with an incrementing `depth: N` attribute.
- [x] Compound inputs containing explicit scope limits or risk parameters route out of bare insistence into bounded risk acceptance (exit 2) or requirement revision (exit 3).
