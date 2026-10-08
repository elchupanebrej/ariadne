import { MockDatabasePool } from "./pool.js";
import { processWorkItem } from "./worker.js";

export async function runReproducibleCheck(
  workerFn = processWorkItem,
  poolConfig = { connectionLimit: 10, connectionTimeoutMillis: 200 },
) {
  const pool = new MockDatabasePool(poolConfig);
  const totalItems = 25;
  const items = Array.from({ length: totalItems }, (_, i) => ({
    id: `work-item-${i + 1}`,
    shouldFail: i < 15,
  }));

  let exhaustionObserved = false;
  let errorMsg;
  let errorsTriggered = 0;

  let activeCount = 0;
  let idleCount = 0;

  try {
    for (const item of items) {
      try {
        await workerFn(item, pool);
      } catch (err) {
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
