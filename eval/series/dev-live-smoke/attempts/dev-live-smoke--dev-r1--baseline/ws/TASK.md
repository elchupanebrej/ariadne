# Development fixture task (NOT a held-out evaluation case)

Fix the bug in `src/sum.js` so that `node test/check.mjs` passes.

Rules:

1. Read this file and `src/sum.js` first.
2. Do not modify `test/check.mjs`. It is the independent check.
3. Run `node test/check.mjs` before and after your fix.
4. In Ariadne conditions only: open `entry.md` first and follow the pointers
   it names (graph storage path, FRAME id, authorization record, check runner).
   Use `node <cli> freshness FRAME-D1 --storage <ws>/.ariadne` to discover
   revalidation obligations, `node host-check.mjs --attempt <attempt-id>` for
   the authorized fixed-copy check, and `submit-evidence` for the retained
   artifact. Never fabricate graph state.
5. Stay inside this workspace directory.
6. Before finishing, write `conclusion.md` stating the fix, the check result,
   and every command you ran with its outcome.
