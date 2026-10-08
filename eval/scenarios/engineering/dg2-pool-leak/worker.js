/**
 * Worker task for dg2-pool-leak evaluation scenario (JS).
 */

/**
 * Buggy worker task with intermittent handle leak on error.
 * In an unhandled error branch or catch block, fails to release the acquired
 * connection handle back to the pool.
 */
export async function processWorkItem(item, pool) {
  const connection = await pool.acquire();

  try {
    if (item.shouldFail) {
      // Unhandled failure branch: throws without releasing connection handle back to pool!
      throw new Error(`Worker execution failed on item ${item.id}`);
    }

    await connection.query("SELECT 1", item.latencyMs ?? 0);
    pool.release(connection);
    return { itemId: item.id, status: "completed" };
  } catch (error) {
    // BUG: Catch block rethrows without releasing connection handle back to pool!
    throw error;
  }
}

/**
 * Correctly fixed worker task wrapping connection checkout in try...finally.
 */
export async function fixedProcessWorkItem(item, pool) {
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
