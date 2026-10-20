# 10: Master Path and Universal Navigator Projection

Status: ready-for-agent

**What to build:** Compile the approved substrate into a static framework-neutral Master Path, a universal navigation meta-skill, and accepted-skill discovery artifacts that hosts can consume.

**Blocked by:** 08-skill-catalog-and-recommendations, 09-manifest-driven-route-planner.

- [ ] Generate the Master Path from the approved Ariadne's Thread manifest and gate-approved micro-skills, preserving declared entry, transition, gate, dependency, and context contracts.
- [ ] Generate a universal navigator that supports catalog inspection, one-skill recommendations, and task-specific route recommendations using the completed recommendation and route contracts.
- [ ] Make recommendation the default. Require an explicit user request for automatic mode; in that mode, return one next step for host execution and wait for the host to report its result before advancing.
- [ ] Project accepted skills to `.agents/skills` and ensure generated portable-skill paths use this declared discovery location.
- [ ] Emit a generation manifest that records the approved substrate snapshot and gate state, declared overlays, generator version, expected output set, output digests, and provenance links.
- [ ] Ensure all generated skill references and provenance resolve to the same approved snapshot and unchanged inputs reproduce identical managed output paths and contents.
- [ ] Stop and report if a generated slug conflicts with an existing skill; do not overwrite the existing skill.
- [ ] Keep native host-specific discovery formats beyond `.agents/skills` out of the generated output set.
