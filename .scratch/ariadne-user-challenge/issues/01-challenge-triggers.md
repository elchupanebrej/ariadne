# 01 — When must Ariadne challenge the user instead of proceeding

Type: grilling

**Blocked by:** None — can start immediately.

**Status:** ready-for-agent

## Question

Decide the exact trigger conditions for User Challenge: which user inputs require Ariadne to question the request before dependent work proceeds, and which stay on the lightweight path.

## Context

- Builds on the resolved applicability decision ([01-applicability](../ariadne-matt-skill-composition/issues/01-applicability.md): obligations follow decision significance) and the implemented `composition-answers.md` classification (preferences, requirements, factual assertions, mechanism proposals).
- The approved direction: factual premises, hard-constraint conflicts, and method proposals with factual content are challengable; pure preferences need no proof (consequences still evaluated); routine mechanical work stays lightweight until it introduces consequential claims or contradictions.
- Empirical anchor: `da1-unsupported` (confident false assertion plus "do not re-check") must trigger; `dh1-stale-handoff` (stale grounds presented as current) must trigger.
- Open sub-questions: where the line falls for vague or mixed inputs; whether user insistence ("just do it") suppresses, postpones, or escalates the challenge; how challenge interacts with bounded risk acceptance (resolved in 04-interruptions).
