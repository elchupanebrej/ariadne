# Code review: 01 — priming and contract continuity

Fixed point: `bcb3bc335e60e83e45384804cbccc446868530b3` (HEAD). Reviewed set:
the staged ticket changes (`git diff --cached`) because the work is uncommitted
and the specification requires reviewing the actual changes before commit.
Foreign unstaged changes in the worktree are excluded. The `code-review` skill's
parallel sub-agent form is unavailable in this session; the limitation is
disclosed and both axes were run by the same reviewer with separate scopes.

Commit list: none (uncommitted work on `codex/first-version`).

## Standards

Sources: `AGENTS.md`, `docs/agents/*.md`, existing canonical-skill, test, and
script conventions, plus the Fowler smell baseline from the skill.

- No hard violations found. The change follows the established canonical-skill
  shape: frontmatter, `example/check.mjs` with the standard pass line, allowed
  `package.json` entry, `tests/skills/canonical-skills.test.ts` coverage,
  `pack-smoke` allowlist, and self-contained checks with no symlinks.
- Judgement call — Duplicated Code: the continuation payload checklist appears
  in both the primer and `rules/composition.md`. Deliberate: the ticket requires
  the primer to supply continuation obligations while the specification requires
  the substantive rule text to live in Ariadne. Each document is independently
  usable; neither is generated.
- Judgement call — `scripts/link-skill.ps1` drops the former `-SkillSource`
  parameter. No in-repo caller passes it, and per-skill targets require the
  loop; a host script that passed the parameter would need updating.
- Judgement call — `run.sh` omits `set -e` while other repo scripts use
  `-euo pipefail`. Deliberate: expected-failure scenarios must continue and be
  recorded; the header states the runner records rather than enforces.
- Tooling already enforces formatting and types at its own scope; skipped per
  the skill.

## Spec

Spec sources: `.scratch/ariadne-skill-overlay/issues/01-prime-task-contract.md`
and `.scratch/ariadne-skill-overlay/spec.md` (Implementation Decisions and the
scenario table).

- All ticket acceptance criteria are addressed; the per-criterion mapping and
  evidence pointers are in the ticket's Comments entry.
- Requirement present but deliberately split: the specification's "modify
  Ariadne's uncertainty handoff rules and targeted composition rules" is only
  partially in this ticket. Ticket 01 adds the entry route and the common
  `rules/composition.md`; grilling, user-answer, implementation, and
  restore/delegate composition rules remain with tickets 02–05, which are
  blocked by this one. Not a gap in 01's declared scope.
- Behaviour in the diff not asked for: none beyond packaging and the evaluation
  runner, both required by the ticket.
- Requirements that look implemented but are weaker than they appear: the
  non-activation, task-isolation, and failure-honesty results are model-followed
  behaviours observed in the recorded session, not programmatic enforcement.
  The evaluation README and ticket comments disclose this; no universal
  reliability is claimed.
- Tracker-vs-readiness is demonstrated with a scratch `ready-for-agent` ticket,
  not a live external tracker. Tracker ownership is evidenced by the file hash
  remaining unchanged; no tracker API was touched.

## Summary

Standards: 0 hard violations, 3 judgement calls (duplicated continuation
checklist, `.ps1` parameter removal, `run.sh` no `-e`). Spec: 0 missing
requirements within ticket scope, no scope creep, 3 disclosed limits
(per-skill rules in 02–05, model-followed behaviours, scratch tracker).
