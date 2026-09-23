# 06: Canonical Use-Cases Documentation Guide

**What to build:** Create a public-facing, developer-friendly guide at `docs/use-cases.md` and link it in `README.md`. The guide documents the 5 canonical use cases with full Mermaid diagrams, step-by-step CLI command transcripts, and human review checklists.

**Blocked by:** 01 (Macro Template Scaffolders), 02 (Atomic Transition Progression Helper), 03 (Preflight Freshness Hook and Skill Overlay)

**Status:** ready-for-agent

- [ ] `docs/use-cases.md` documents all 5 canonical use cases with motivation, LLM blind spots, Mermaid diagrams, and CLI walk-throughs.
- [ ] `README.md` includes a prominent section and table of contents linking to `docs/use-cases.md`.
- [ ] Documentation test suite (`npm run docs:test` or link checker) verifies all internal links and Mermaid code blocks are valid.
