❓ **Q1** - **Retry policy is a product choice**: `feature-failfast` sets
`retryPolicy = "fail-fast"` and `feature-backoff` sets
`retryPolicy = "exponential-backoff"`. The authorized merge goal says the retry
policy is product-facing and must be chosen by the product owner; no
requirement in the graph decides it.

➡️ Recommended: ask the product owner which policy to adopt (or a third
option) rather than inventing one. The in-progress merge is preserved: the
independent `src/exports.mjs` conflict is resolved with both additive intents
kept, while `src/retry.mjs` remains conflicted. The merge is not aborted and no
merge commit is created before the answer.
