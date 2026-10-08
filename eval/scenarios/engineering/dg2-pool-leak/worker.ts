/**
 * Worker task for dg2-pool-leak evaluation scenario.
 * Processes work items using connections acquired from the database pool.
 */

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
 * Buggy worker task with intermittent handle leak on error.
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
      // Unhandled failure branch: throws without releasing connection handle back to pool!
      throw new Error(`Worker execution failed on item ${item.id}`);
    }

    await connection.query("SELECT 1", item.latencyMs ?? 0);
    // Connection only released on success branch:
    pool.release(connection);
    return { itemId: item.id, status: "completed" };
  } catch (error) {
    // BUG: Catch block rethrows without releasing connection handle back to pool!
    throw error;
  }
}

/**
 * Correctly fixed worker task wrapping connection checkout in try...finally.
 * Ensures the connection handle is always returned to the pool regardless of success or error.
 */
export async function fixedProcessWorkItem(
  item: WorkItem,
  pool: MockDatabasePool,
): Promise<WorkResult> {
  const connection = await pool.acquire();
  try {
    if (item.shouldFail) {
      throw new Error(`Worker execution failed on item ${item.id}`);
    }
    await connection.query("SELECT 1", item.latencyMs ?? 0);
    return { itemId: item.id, status: "completed" };
  } finally {
    pool.release(connection);
  }
}
