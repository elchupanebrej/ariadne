/**
 * Worker task with intermittent handle leak on error.
 * In an unhandled error branch or catch block, fails to release the acquired
 * connection handle back to the pool.
 */
export async function processWorkItem(item, pool) {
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
