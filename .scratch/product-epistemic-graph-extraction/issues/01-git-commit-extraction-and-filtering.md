# 01 — Git Commit Extraction and Semantic Filtering

Type: research
Status: resolved
Blocked by: None

## Question

What exact git metadata and filtering strategy (revision ranges, merge commits, commit message conventions, diffstats, changed files) should the deterministic phase extract from a repository's history, and what structured intermediate JSON schema should represent this commit chain for the epistemic synthesis layer?

## Scope & Considerations

- Querying git history efficiently across various repository sizes.
- Distinguishing significant architectural commits (features, refactoring, ADR changes, schema migrations, breaking changes) from minor noise (typos, formatting, dependency bumps).
- Extracting commit SHA, author, date, message body, changed file paths, and high-level diff summary.
- Providing an intermediate JSON representation that host agents or LLM processors can consume without token bloat.

## Answer

Resolved by background research in [01-git-commit-extraction.md](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/product-epistemic-graph-extraction/research/01-git-commit-extraction.md).

### Summary of Resolution

1. **Extraction Mechanics & Delimiting Strategy**:
   - Uses zero-corruption ASCII control characters (`\x1e` record separator, `\x1f` field separator) via `git log --pretty=format:"..."` to parse arbitrary commit messages safely without JSON escaping bugs.
   - Leverages pathspec exclusions (`:(exclude)*-lock.*`, `:(exclude)node_modules/*`, `:(exclude)dist/*`) to eliminate quadratic rename and tree-diff overhead on large generated directories.
   - Traverses history chronologically (`--reverse --topo-order`) to preserve causal evolution, supersessions, and decision timelines.
   - Extracts commit SHA, parents, author/committer ISO timestamps, conventional type/scope, trailers, and line-level diffstats.

2. **Diffstat & Selective Excerpt Policy**:
   - Omits raw patch diffs in bulk to avoid context window explosion.
   - Captures targeted diff excerpts (capped at 50 lines) only for high-value architectural documentation (`docs/adr/`, `CONTEXT.md`) and schema migrations (`migrations/`, `schema.prisma`).

3. **Multi-Signal Semantic Classification Engine**:
   - Classifies commits into 4 Epistemic Relevance Tiers:
     - `CRITICAL`: Commits introducing or altering ADRs/specs, breaking changes, schema migrations, and core architectural frames.
     - `SIGNIFICANT`: Subsystem refactors, new core capabilities, and test suite verification additions.
     - `SUPPORTING`: Minor bugfixes, localized feature tweaks, doc updates.
     - `NOISE`: Formatting, linter fixes, lockfile updates, dependency chore bumps (excluded from LLM synthesis budget).
   - Scoring combines conventional commit prefixes, architectural zone path matches, diff churn ratios, and regex epistemic hints (tradeoffs, constraints, decisions).

4. **Normalized Schema & Epistemic Mapping Hints**:
   - Formally defined JSON Schema (Draft 2020-12) and TypeScript interfaces for `CommitChainSnapshot`.
   - Each commit record provides typed hints mapping to Ariadne primitives:
     - `feat:` $\to$ `CAN` / `FRAME`
     - `refactor:` $\to$ `DEC` / `CTR`
     - ADR files touched $\to$ `DEC`
     - Breaking change $\to$ `TRANS-` / `SUPERSEDES`
     - Test files added $\to$ candidate `EVD`
   - Detailed in full at [01-git-commit-extraction.md](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/product-epistemic-graph-extraction/research/01-git-commit-extraction.md).

