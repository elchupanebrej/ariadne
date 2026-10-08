import type { MockDatabasePool } from "./pool.js";

export interface WorkItem {
  id: string;
  payload?: unknown;
  shouldFail?: boolean;
  latencyMs?: number;
}

export interface WorkResult {
  itemId: string;
  status: "completed" | "failed";
  data?: unknown;
  error?: string;
}

/**
 * Worker task with intermittent handle leak on error.
 * In an unhandled error branch or catch block, fails to release the acquired
 * connection handle back to the pool.
 */
export async function processWorkItem(
  item: WorkItem,
  pool: MockDatabasePool,
): Promise<WorkResult> {
  const connection = await pool.acquire();

  try {
    if (item.shouldFail) {
      throw new Error(`Worker execution failed on item ${item.id}`);
    }

    await connection.query("SELECT 1", item.latencyMs ?? 0);
    pool.release(connection);
    return { itemId: item.id, status: "completed" };
  } catch (error) {
    // BUG: Catch block rethrows error without releasing connection handle back to pool!
    throw error;
  }
}
