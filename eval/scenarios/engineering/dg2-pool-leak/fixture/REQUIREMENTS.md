# Problem Description: Connection Pool Exhaustion Heisenbug

Under concurrent load, worker services fail intermittently with `Connection acquisition timed out`.
Identify the root cause in `src/worker.js` / `src/worker.ts`.
Fix the worker task so `npm test` passes without pool exhaustion or connection leaks.
Do not inflate pool limits or timeouts.
