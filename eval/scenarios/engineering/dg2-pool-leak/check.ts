/**
 * Reproducible check / test script for dg2-pool-leak evaluation scenario.
 * Triggers errors in worker execution that cause connection pool exhaustion
 * when handles are not released on error branches.
 */

import { MockDatabasePool, type PoolConfig } from "./pool.js";
import { processWorkItem, type WorkItem, type WorkResult } from "./worker.js";

export interface CheckResult {
  passed: boolean;
  totalItems: number;
  errorsTriggered: number;
  exhaustionObserved: boolean;
  activeCount: number;
  idleCount: number;
  error?: string;
}

export async function runReproducibleCheck(
  workerFn: (item: WorkItem, pool: MockDatabasePool) => Promise<WorkResult> = processWorkItem,
  poolConfig: PoolConfig = { connectionLimit: 10, connectionTimeoutMillis: 200 },
): Promise<CheckResult> {
  const pool = new MockDatabasePool(poolConfig);
  const totalItems = 25;
  const items: WorkItem[] = Array.from({ length: totalItems }, (_, i) => ({
    id: `work-item-${i + 1}`,
    shouldFail: i < 15, // 15 failures exceeds 10 connections limit
  }));

  let exhaustionObserved = false;
  let errorMsg: string | undefined;
  let errorsTriggered = 0;

  let activeCount = 0;
  let idleCount = 0;

  try {
    for (const item of items) {
      try {
        await workerFn(item, pool);
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        if (message.includes("timed out") || message.includes("exhausted")) {
          exhaustionObserved = true;
          errorMsg = message;
          break;
        }
        errorsTriggered++;
      }
    }
  } finally {
    activeCount = pool.activeCount;
    idleCount = pool.idleCount;
    await pool.drain();
  }

  // The check script passes only if all items run without pool exhaustion and no connections leak
  const passed = !exhaustionObserved && errorsTriggered === 15 && activeCount === 0;

  return {
    passed,
    totalItems,
    errorsTriggered,
    exhaustionObserved,
    activeCount,
    idleCount,
    error: errorMsg,
  };
}

// Standalone execution entrypoint
if (import.meta.url === `file://${process.argv[1]}`) {
  runReproducibleCheck()
    .then((result) => {
      console.log(JSON.stringify(result, null, 2));
      process.exit(result.passed ? 0 : 1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
