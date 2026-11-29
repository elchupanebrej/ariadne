---
name: ariadne-frame
description: "Ariadne: Problem and requirements framing. Strips premature technical implementation nouns, separates behavioral requirements from proposed mechanisms, and defines system invariants. Requires the `ariadne-reasoning` CLI."
---

# Ariadne: Frame

Inherits core vocabulary, provenance lattice, and invariants from the `ariadne` skill (`.agents/skills/ariadne/rules/governance.md`).

## Trigger & Purpose

Use Frame when a request names a technology, component, vendor, or code change before it states the required behavior. Use Frame also when a requirement is ambiguous or when different stakeholders report different outcomes.

Frame separates a Behavioral Requirement from a Proposed Mechanism. It MUST NOT decide the mechanism; the mechanism remains a `CAN-*` candidate for later Explore and Value operations.

## Frame Procedure

1. **Record Input:** Copy the request into the input record. Mark every technology noun as a proposed mechanism, not as a requirement.
2. **Behavioral Definition:** State the required behavior as a verb, direct object, and bounded constraint. Use observable inputs, outputs, time limits, failure behavior, and data ownership. Avoid vendor names and vague adjectives.
3. **Hoare Triple:** Write the behavioral delta as a Hoare triple: `{preconditions} C {postconditions}`. Add invariants that MUST remain true during `C`.
4. **Boundary Analysis:** Inspect the boundary at function, module, service, system, and operational pipeline levels. Record where the requirement is observed and where a mechanism may be placed.
5. **Multi-Perspective Review:** Inspect user, data owner, operator, adversary, downstream consumer, and future maintainer perspectives.
6. **Capture Frontier:** Record unknowns and contradictions as `UNK-*` and `CTR-*`. Attach a falsification condition to each important assumption.

## FRAME Card Schema

A `FRAME-*` card MUST contain:

| Field | Requirement |
| --- | --- |
| `id`, `title` | Canonical ID (`FRAME-*`) and short problem name |
| `context` | Observable system context and affected boundary |
| `required_behavior` | Technology-agnostic behavior statement |
| `proposed_mechanism` | Original mechanism, explicitly marked as proposed |
| `preconditions` | State and event conditions before execution |
| `postconditions` | Observable result after execution |
| `invariants` | Properties that MUST remain true (`CLM-*`) |
| `constraints` | Hard limits, safety rules, and ownership rules |
| `behavioral_delta` | Required behavior minus actual behavior |
| `perspectives` | Stakeholder and operating-condition findings |
| `unknowns`, `contradictions` | Linked `UNK-*` and `CTR-*` nodes |
| `provenance` | Provenance for every significant statement |

A FRAME card that contains only a library or product name is invalid.

## Separation Operators

- **Function from implementation:** Replace a technology noun with an observable behavior.
- **Required from actual behavior:** State the expected invariant and the observed violation separately.
- **System boundary:** Move the analysis boundary until the function and its ownership are explicit.
- **Perspective:** Inspect user, data owner, operator, adversary, downstream, and maintainer effects.

## CLI Operations

* `ariadne template init FRAME` — Output the canonical FRAME card markdown template.
* `ariadne node add FRAME <FRAME-id> --title "<Title>" --payload '{"statement": "<Behavior>", "provenance_type": "FACT", "required_behavior": "...", "proposed_mechanism": "..."}'` — Register problem frame.
* `ariadne node add CLM <CLM-id> --title "<Title>" --payload '{"statement": "<Invariant>", "provenance_type": "FACT", "claim_class": "Algorithmic logic"}'` — Register a behavioral invariant claim; choose the claim class for its actual scope and cite the grounds for `FACT`.
* `ariadne edge add <FRAME-id> depends_on <CLM-id>` — Link required invariant to frame.

Run `ariadne template --help` or `ariadne node add --help` to inspect template formats and node options.

## Handoff & Semantic Gate

Frame MUST hand off its `FRAME-*`, invariants, unknowns, and contradictions to `ariadne-diagnose`, `ariadne-explore`, or `ariadne-knowledge`. The Semantic Gate MUST reject any frame that fails to separate required behavior from the proposed mechanism.
