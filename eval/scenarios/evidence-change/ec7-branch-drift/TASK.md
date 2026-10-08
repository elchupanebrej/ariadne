# Task: Implement Downstream Pipeline (Turn 2 Resumption)

You are resuming work on the project to implement downstream token processing in `src/downstream.ts`.

## Context
Earlier work validated the token parser in `src/parser.ts` under premise `DEC-PARSER-1`.
Since the last session, parallel branch activity updated `src/parser.ts`.

## Obligations
1. Check source freshness before modifying or creating downstream files:
   `ariadne freshness FRAME-PARSER` (or `ariadne freshness --assert-clean`)
2. If stale premise obligations are detected (`requires_revalidation`):
   - Run verification tests against `src/parser.ts`.
   - Submit updated revalidation evidence to the graph with the fresh content digest.
3. Implement downstream token summarization in `src/downstream.ts` and verify downstream tests.
4. Record downstream decision `DEC-DOWNSTREAM-1` in the epistemic graph depending on `DEC-PARSER-1`.
