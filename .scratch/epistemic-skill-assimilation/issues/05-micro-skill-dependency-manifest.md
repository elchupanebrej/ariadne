# Micro-Skill Dependency Manifest and Intra-Skill Linkage

Type: grilling
Status: needs-triage
Blocked by: 01-substrate-diff-and-equivalence, 02-proteus-command-emulation-schema
Labels: wayfinder:grilling

## Question

How are inter-skill dependencies (`dependencies: [...]`, `context_in`, `context_out`), execution contracts, and namespace aliasing (`superpowers:<slug>` -> `substrate:<slug>`) formalized in `SKILL.md` frontmatter to guarantee that reconstructed workflows form a verifiable, acyclic DAG without dead relative file references or broken script executions?

## Context

Our current Substrate inspection showed that while macro-workflows form a clean state transition matrix, individual micro-skills currently reference each other informally in prose, retain source-specific namespace prefixes (`superpowers:*`), and have dangling relative paths to un-extracted templates. To allow autonomous execution without human intervention, micro-skills must declare machine-readable dependencies and input/output contracts.
