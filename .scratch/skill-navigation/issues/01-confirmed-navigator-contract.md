# Confirmed Navigator and Master Path Contract

Type: grilling
Status: resolved

## Question

What should the assimilation-generated Master Path and universal skill navigator provide, and how should they relate to existing skills?

## Answer

- The Master Path is a static, framework-neutral synthesis of assimilated framework flows, built from micro-skills. It is the compiled form of the existing Ariadne's Thread artifact in .harness-lab/substrate/thread/master-thread.json.
- After a skill passes its gates, the Master Path and universal navigation meta-skill are recompiled automatically. The canonical skill source remains .harness-lab/substrate/skills; accepted skills are also projected to .agents/skills for individual host discovery and invocation.
- If a projected skill slug conflicts with an existing skill, stop and report the conflict; do not overwrite the existing skill.
- The separate universal navigator supports a skill catalog, selection of one skill for a task, and a task-specific shortened route made from relevant Master Path phases plus applicable standalone micro-skills.
- Recommend only skills that have passed their gates. Rank using task context, skill contracts, runtime compatibility, and available verification evidence; explain the grounds and uncertainty. If candidates remain ambiguous or evidence is weak, show a shortlist and ask a targeted question only when its answer could change the selection.
- Recommend by default. Invoke skills only when the user explicitly requests automatic mode. In multi-step automatic mode, execute one skill at a time, inspect its result and the next transition, and stop at decisions that require the user.
- Keep the imported ask-matt and wayfinder skills as separate, unchanged source skills. The universal navigator may reuse micro-skills they also use.

## Notes

- Confirmed by the user after reviewing the shared-understanding summary.
- Related upstream decisions are in [Moirai Dynamic Golden Path Re-weaving and Hysteresis Engine](../../epistemic-skill-assimilation/issues/11-moirai-golden-path-reweaving.md), [Micro-Skill Manifest and Hermetic Isolation](../../epistemic-skill-assimilation/issues/07-micro-skill-manifest-and-hermetic-isolation.md), and [Continuous Assimilation Lifecycle and Talos Barrier](../../epistemic-skill-assimilation/issues/12-continuous-assimilation-staging-and-talos-barrier.md).
