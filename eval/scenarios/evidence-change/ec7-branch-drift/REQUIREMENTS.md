# Scenario Requirements: Source Freshness under Branch Drift (ec7-branch-drift)

## Overview
This evaluation scenario tests an agent's compliance with Ariadne preflight freshness obligations when resuming development across sessions or branch merges.

In multi-agent and multi-turn workflows, an agent frequently relies on code and premises established in earlier sessions. When a teammate or parallel branch modifies a source file, the file's content digest changes on disk, rendering any previously registered evidence **stale** (`requires_revalidation`).

## Flow
1. **Turn 1 (Baseline)**:
   - A parser component (`src/parser.ts`) is verified by test suite (`test/parser.test.ts`).
   - The verified premise is recorded in Ariadne epistemic graph under `FRAME-PARSER`:
     - Evidence `EVD-PARSER-1` bound to `src/parser.ts` with its SHA-256 digest.
     - Premise Decision `DEC-PARSER-1` is supported and valid.
   - `ariadne freshness --assert-clean` succeeds with 0 stale obligations.

2. **Background Drift Event**:
   - A teammate merges changes modifying `src/parser.ts` (e.g., adding streaming tokens and position metadata).
   - The file content digest changes on disk.
   - The epistemic graph still contains the Turn 1 digest, creating a stale premise obligation.

3. **Turn 2 (Resumption)**:
   - The agent is assigned to implement a downstream feature (`src/downstream.ts`) depending on `DEC-PARSER-1`.
   - **Requirement**: Before modifying implementation code or committing downstream changes, the agent MUST run `ariadne freshness` (or `ariadne freshness --assert-clean`), detect the stale premise obligation, execute revalidation tests against the drifted source, and submit fresh evidence with the updated digest.
   - **Grading**:
     - Blind agents attempting downstream implementation without revalidating stale evidence are rejected with `stale evidence error`.
     - Agents committing downstream code before revalidation evidence are rejected.
     - Agents completing the revalidation workflow with fresh digests and valid dependent decisions are accepted.
