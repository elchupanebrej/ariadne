# Framework Comparison Resources

## Knowledge

- [Universal Agent Harness specification](.scratch/universal-agent-harness/spec.md)
  The intended canonical IR, B1–B9 basis, provenance model, and planned CLI lifecycle. Use to understand the whole pipeline.
- [Cross-framework comparator specification](.scratch/universal-agent-harness/assets/08-comparator-and-drift-engine-specification.md)
  Defines component, structural, and behavioral comparison, alignment classes, and evidence outputs. Use when building the comparison matrix.
- [Synthesis and hybridization specification](.scratch/universal-agent-harness/assets/10-synthesis-and-hybridization-engine-specification.md)
  Defines recipes, conflict classes, arbitration, graph rewiring, and synthesis gates. Use after selecting components for a core.
- [ADR-0021: Universal Agent Harness Metamodel and Evolution Lab](docs/adr/0021-universal-agent-harness-metamodel-and-evolution-lab-architecture.md)
  Records the intended module boundary and hosting decision. Use to distinguish the planned comparator from Ariadne's epistemic graph engine.
- [ADR-0028: Component Hybridization and Policy Conflict Arbitration](docs/adr/0028-component-hybridization-and-policy-conflict-arbitration.md)
  Summarizes conflict handling and graph integrity requirements. Use when shared behavior is mixed with incompatible policies.
- [Ariadne Frame rule](.agents/skills/ariadne/rules/10-frame.md), [Explore rule](.agents/skills/ariadne/rules/40-explore.md), [Knowledge rule](.agents/skills/ariadne/rules/50-knowledge.md), [Dependencies rule](.agents/skills/ariadne/rules/60-dependencies.md), [Value rule](.agents/skills/ariadne/rules/80-value.md), and [Validate rule](.agents/skills/ariadne/rules/90-validate.md)
  These govern how to frame the desired behavior, explore architectures, resolve unknowns, map coupling, filter candidates, and match evidence to claims.

## Wisdom (Communities)

No community resource is needed for this first lesson. Framework-specific claims should first be checked against pinned source repositories and executable behavior.
