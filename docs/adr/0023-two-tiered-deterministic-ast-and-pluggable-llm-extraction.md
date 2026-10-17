# Two-Tiered Deterministic AST and Pluggable LLM Extraction

**Status: accepted; amended in part by [ADR-0031](0031-external-agent-controlled-llm-semantic-judgment.md).**

The deterministic Tier 1 extraction contract remains in force. The optional Tier 2 semantic classifier is now executed by the external agent's LLM through the prepare → judge → submit loop in ADR-0031. The CLI exposes remainder slices and structural evidence, validates submitted classifications, and incorporates them into Canonical IR; it does not invoke a provider or callback.

The Universal Agent Harness Metamodel & Evolution Lab employs a strict two-tiered extraction boundary: a Tier 1 deterministic AST extraction engine that operates completely offline with zero API calls, guaranteed reproducibility, and zero marginal cost, paired with an optional Tier 2 pluggable LLM semantic classifier for unstructured heuristics.

## Context and Decision

Harness extraction must run reliably in CI pipelines, local developer environments without cloud API credentials, and high-throughput regression suites. However, agent frameworks contain both highly structured syntax (YAML frontmatter, Markdown headings, bash commands, JSON schemas, typed exports) and unstructured natural language instructions, persona descriptions, and heuristic guidelines.

Relying exclusively on LLM calls causes:
1. Nondeterministic extraction outputs across identical repository commits.
2. High latency and economic cost when ingesting historical repository commits or large skill libraries.
3. Inability to run test suites offline or in sandboxed CI environments.

Conversely, relying exclusively on basic regex matching fails on nuanced semantic boundaries.

We established a strict two-tiered extraction architecture:
- **Tier 1 (Deterministic AST Parser)**: Extracts Markdown AST tokens, YAML frontmatter, fenced code blocks, RFC 2119 normative keywords (`MUST`, `SHOULD`, `MAY`), tool invocations, file references, and explicit DAG dependencies. Tier 1 guarantees 100% reproducible canonical IR, runs in milliseconds offline, and serves as the mandatory oracle for all automated CI quality gates.
- **Tier 2 (Pluggable LLM Semantic Classifier)**: Operates downstream of Tier 1 as an optional semantic enrichment stage. Tier 2 receives structured AST tokens and unnormalized text slices, classifying ambiguous natural-language intent into canonical Basis dimensions and assigning a confidence score `[0.0, 1.0]` and rationale.

Every extraction claim explicitly records its `extraction_method` (`deterministic-ast`, `llm-structured`, `heuristic-regex`, `manual-curation`) and confidence in its immutable provenance record.

## Considered Options

- **LLM-Only Extraction Pipeline**: Rejected. Violates offline execution requirements, introduces nondeterminism into regression testing, and makes CI tests vulnerable to external network failures and token rate limits.
- **Pure Regex Pattern Matching**: Rejected. Brittle against diverse Markdown formatting, multi-line nested code blocks, and variations in framework idioms.
- **Hardcoded Framework-Specific Custom Parsers**: Rejected. Lacks extensibility for ingesting new frameworks without rewriting parser core code.

## Consequences

- Offline test suites and deterministic quality gates can run on Tier 1 AST extraction without cloud dependencies.
- Tier 2 semantic classification is requested and performed by the external agent's LLM through the prepare → judge → submit loop in ADR-0031; it is not enabled by a CLI flag and is never invoked inside Evolution Lab.
- CI validation suites for deterministic behavior remain fast, repeatable, and cost-free; live external-LLM E2E runs are separate from those suites.
