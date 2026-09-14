# Host activation observation (session inventory)

This file records a session observation, not a scriptable check: the available
skills exposed to the evaluated agent session. The agent's own skill inventory
listed every one of the 35 baseline entries, including all six in-progress
skills that the plugin excludes from distribution. The filesystem link state
that explains this is in `inventory.md` and
`../inventory-baseline-vs-installed.md`.

Activated baseline entries observed (35/35):

- engineering (18): `ask-matt`, `code-review`, `codebase-design`,
  `diagnosing-bugs`, `domain-modeling`, `grill-with-docs`, `implement`,
  `improve-codebase-architecture`, `prototype`, `research`,
  `resolving-merge-conflicts`, `setup-matt-pocock-skills`, `tdd`, `to-spec`,
  `to-tickets`, `triage`, `wayfinder`, `wizard`.
- productivity (7): `grill-me`, `grilling`, `handoff`, `teach`,
  `to-questionnaire`, `wait-what`, `writing-for-agents`.
- misc (4): `git-guardrails-claude-code`, `migrate-to-shoehorn`,
  `scaffold-exercises`, `setup-pre-commit`.
- in-progress (6): `claude-handoff`, `loop-me`, `setup-ts-deep-modules`,
  `writing-beats`, `writing-fragments`, `writing-shape`.

Also exposed but outside the 35-entry baseline: the project skills `ariadne`,
`ariadne-prime`, `methodize`, `methodize-ariadne`, `codebase-design`
(project copy), `domain-modeling` (project copy), `grilling` (project copy),
`customize-opencode`, `graphify`, `i-have-adhd`, `ponytail`, `find-skills`,
`writing-great-skills`, and the `gsd-*` set.

Limits: this observation covers one host session. It does not establish
activation on other hosts, plugin installations, or configurations, and it does
not establish that an activated skill's procedure was behaviorally verified
(the per-skill evaluation status is in `../coverage-matrix.md` and the README).
