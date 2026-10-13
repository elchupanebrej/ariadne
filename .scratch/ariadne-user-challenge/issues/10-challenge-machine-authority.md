# 10 — When do machine-generated outputs trigger a challenge

Type: grilling

**Blocked by:** None — can start immediately.

Status: ready-for-human

## Question

Decide when machine-generated outputs (linter, CI, test results, static checks) cited as grounds or authority must be challenged versus accepted as scoped evidence: whose citation matters (user, harness, subagent), what provenance the grounds require, and what fires when a machine output is presented as authority for a claim beyond its scope.

## Context

- Builds on claim-matched evidence (`composition-grilling.md`, composition map 03-evidence) and the overlay-06 IV4c/IV4d discipline (a static check proves only its scope; broader claims stay UNRESOLVED with no support edge), plus 01's trigger classes.
- The approved direction: machine outputs are evidence with a scope, never authority by themselves — but the boundary is open when the *user* presents them ("CI is green, ship it"). That is a factual premise with grounds actually cited, unlike `da1-unsupported`'s fabricated ones, so 01's factual-premise trigger seems to apply yet resolves differently.
- Open sub-questions: is "CI is green" a supported premise (challenge fires and resolves immediately as supported) or does the citation itself require provenance verification first; does presenting machine output as authority for a beyond-scope claim fire Warning or Block; how machine outputs relayed by a subagent interact with ticket 08; whether resolution here is an `EVDREQ` run or the grounds check itself is the resolution.
