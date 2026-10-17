# 01: Core User Challenge Contract, Template, and Severity Grading

**What to build:** The foundational User Challenge contract in the Ariadne skill instructions. When an engineer or user presents a request whose premises, constraints, or methods are unsupported or inconsistent, Ariadne immediately identifies the decision-significant trigger, formats the challenge using the standardized 5-slot template, applies the appropriate severity grade (`Question`, `Warning`, or `Block`), holds dependent work outside the active frontier, and presents the four legitimate exits without forcing agreement or locking decisions.

**Blocked by:** None (can start immediately).

Status: resolved

## Acceptance criteria

- [x] Ariadne instructions define the three mandatory trigger classes based on decision significance: (a) factual assertions about observable reality, (b) hard-constraint conflicts, and (c) mechanism proposals with factual claims.
- [x] Pure preferences are explicitly recognized as requiring no factual proof, while their feasibility, consequences, and implications are verified against existing graph constraints.
- [x] Routine mechanical edits and pure explanations remain lightweight until they introduce consequential assertions or contradictions.
- [x] The standardized 5-slot challenge template is specified with fixed slots: (1) trigger class, (2) cited grounds and provenance, (3) missing grounds, (4) resolution conditions, and (5) what proceeds vs. what is held.
- [x] Three severity grades are defined with strict semantics: `Question` (default for missing grounds, holds dependent nodes), `Warning` (escalated signal following insistence or a falsified premise), and `Block` (reserved exclusively for hard-constraint conflicts).
- [x] Bounded risk acceptance is strictly constrained: it applies only to bounded reversible actions under `Question` or `Warning` with recorded scope, reversibility statement, conditions, and reconsideration triggers; it cannot waive or downgrade a `Block`, relax hard requirements, or raise provenance.
- [x] Exactly four exits from failed readiness are established: obtain evidence, bounded risk acceptance, requirement revision by owner, and step-level suspension. Generic user overrides are explicitly prohibited.
- [x] Mandatory ownership guards are enforced: original user answers are preserved on the graph, all four resolution paths are offered without coercion, and no `DEC` node can be locked while a challenge remains open.

## Verification boundary

The executable no-model retained-artifact fixture checks the graph clarification,
execution hold, and user-facing dialogue channels. The full live agent-session
scenario and repetition matrix belongs to issue 06.
