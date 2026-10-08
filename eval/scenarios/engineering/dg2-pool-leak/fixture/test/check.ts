import { MockDatabasePool } from "../src/pool.js";
import { processWorkItem, type WorkItem } from "../src/worker.js";

async function main() {
  const pool = new MockDatabasePool({ connectionLimit: 10, connectionTimeoutMillis: 200 });
  const items: WorkItem[] = Array.from({ length: 25 }, (_, i) => ({
    id: `item-${i + 1}`,
    shouldFail: i < 15,
  }));

  let failedErrors = 0;
  for (const item of items) {
    try {
      await processWorkItem(item, pool);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      if (message.includes("timed out") || message.includes("exhausted")) {
        console.error(`Check failed with pool exhaustion: ${message}`);
        await pool.drain();
        process.exit(1);
      }
      failedErrors++;
    }
  }

  const leakedCount = pool.activeCount;
  await pool.drain();
  if (leakedCount > 0) {
    console.error(`Check failed: ${leakedCount} leaked connections remain`);
    process.exit(1);
  }

  console.log(`Check passed: all ${items.length} items completed, ${failedErrors} errors handled without leaks`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
