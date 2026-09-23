# Candidate Problem Archetypes Survey

Type: research
Status: resolved
Blocked by:
Labels: wayfinder:research

## Question

Which concrete engineering scenarios in realistic software repositories best align with Ariadne's 9 reasoning operations and current node schema (`HYP`, `CTR`, `TRF`, `CAN`, `TRANS`, `EVDREQ`, `EVD`, `freshness`, `merge`)?
Specifically investigate and document concrete candidates across:
1. **Root-Cause Diagnosis under Uncertainty**: Intermittent or metastable bugs, queue/retry cascades, off-by-one feedback loops (`OBS` -> `HYP` -> `EVDREQ` -> `EVD` -> falsification).
2. **Architectural Contradictions & Trade-Offs**: Conflicting requirements resolved via TRIZ-inspired separation principles (`CTR` -> `TRF` -> `CAN` -> `VAL-SELECT`).
3. **High-Risk Transition & Migration**: Expand-contract zero-downtime evolution with decommissioning contracts (`TRANS`).
4. **Source-Bound Invalidation in Multi-Agent/Branch Work**: Stale evidence and invalidated premises detected across revisions via `freshness` and `merge`.
5. **Quality Gate Verification**: Pre-commit / pre-merge verification enforcing claim-class compatibility (`gate`).

For each candidate, document:
- The typical failure mode of a raw LLM agent without Ariadne.
- How the scenario maps to Ariadne's graph nodes and operations.
- The implementation delta required (zero changes, prompt-only, or CLI ergonomics).

## Context

Primary sources to examine:
- Existing Ariadne rules in `.agents/skills/ariadne/rules/`
- Existing evaluation cases in `eval/scenarios/`
- Real-world agent failure modes in complex repos (e.g. flaky test loops, silent regression, premature commits)

## Answer

Comprehensive research has been completed and recorded at [docs/research/use-case-candidates-survey.md](../../../docs/research/use-case-candidates-survey.md).

The survey investigated six realistic software engineering archetypes across all 9 Ariadne reasoning operations, mapping each to existing schemas and evaluating the raw LLM failure mode vs. Ariadne's epistemic invariants:

1. **Metastable Concurrency Failure & Heisenbugs (Op 20 Diagnose, Op 70 Dynamics)**: Prevents "shotgun debugging" and timeout bumping via differential diagnosis DAGs (`HYP`), falsification predicates, and Rung 6 automated regression seams.
2. **Architectural Contradictions & Separation Principles (Op 10 Frame, Op 30 Transform, Op 40 Explore, Op 80 Value)**: Prevents shallow arithmetic compromises via TRIZ separation principles (`CTR` -> `TRF` -> `CAN`) and non-compensatory filtering.
3. **Zero-Downtime State Evolution (Op 60 Dependencies, Op 90 Validate)**: Solves broken rolling deploys and permanent migration debt via the 6-state `TRANS` lifecycle, mandatory decommissioning contracts, and cleanup verification tests.
4. **Source-Bound Invalidation in Multi-Agent/Branch Work (Op 50 Knowledge, Op 90 Validate)**: Detects silent premise invalidation across parallel file edits using cryptographic SHA-256 digests (`sources[].content_digest`), `ariadne freshness`, and Causal Quarantine in 3-way branch merge.
5. **Pre-Commit Quality Gate & False Rigor Defense (Op 80 Value, Op 90 Validate)**: Rejects mocked unit tests masquerading as distributed safety or latency verification via `epistemic-gate.ts` claim-class compatibility gates.
6. **Metastable Queue Cascades & Retry Storms (Op 70 Dynamics, Op 30 Transform)**: Replaces naive retry bumping with stock-and-flow dynamics ($dS/dt = \lambda - \mu$), client retry budgets, and chaos recovery proofs under Rung 8 fault injection.

All 6 archetypes require **strictly zero core schema changes**. The survey recommends prioritizing Archetypes 4, 5, 3, and 1 for the canonical specification in Ticket 03.

