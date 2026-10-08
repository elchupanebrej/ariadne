/**
 * Mock database connection pool for dg2-pool-leak evaluation scenario (JS).
 */

export class MockDatabasePool {
  constructor(config = {}) {
    this._connectionLimit = config.connectionLimit ?? config.maxConnections ?? 10;
    this._connectionTimeoutMillis = config.connectionTimeoutMillis ?? 1000;
    this._activeConnections = new Set();
    this._idleConnections = [];
    this._waitQueue = [];
    this._connectionCounter = 0;
    this._closed = false;
  }

  get connectionLimit() {
    return this._connectionLimit;
  }

  get connectionTimeoutMillis() {
    return this._connectionTimeoutMillis;
  }

  get activeCount() {
    return this._activeConnections.size;
  }

  get idleCount() {
    return this._idleConnections.length;
  }

  get totalCount() {
    return this.activeCount + this.idleCount;
  }

  get queueLength() {
    return this._waitQueue.length;
  }

  async acquire() {
    if (this._closed) {
      throw new Error("Cannot acquire connection: pool is closed");
    }

    while (this._idleConnections.length > 0) {
      const conn = this._idleConnections.pop();
      conn._reset?.();
      this._activeConnections.add(conn);
      return conn;
    }

    if (this.totalCount < this._connectionLimit) {
      const conn = this.createConnection();
      this._activeConnections.add(conn);
      return conn;
    }

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const index = this._waitQueue.findIndex((w) => w.timer === timer);
        if (index !== -1) {
          this._waitQueue.splice(index, 1);
        }
        reject(
          new Error(
            `Connection acquisition timed out after ${this._connectionTimeoutMillis}ms (pool exhausted: active=${this.activeCount}, idle=${this.idleCount}, limit=${this._connectionLimit})`,
          ),
        );
      }, this._connectionTimeoutMillis);

      this._waitQueue.push({ resolve, reject, timer });
    });
  }

  release(connection) {
    if (!this._activeConnections.has(connection)) {
      return;
    }

    this._activeConnections.delete(connection);
    connection._setReleased?.();

    if (this._closed) {
      return;
    }

    if (this._waitQueue.length > 0) {
      const next = this._waitQueue.shift();
      clearTimeout(next.timer);
      connection._reset?.();
      this._activeConnections.add(connection);
      next.resolve(connection);
    } else {
      this._idleConnections.push(connection);
    }
  }

  createConnection() {
    const id = `conn-${++this._connectionCounter}`;
    let released = false;

    const conn = {
      id,
      query: async (_sql, durationMs = 0) => {
        if (released) {
          throw new Error(`Cannot query released connection ${id}`);
        }
        if (durationMs > 0) {
          await new Promise((r) => setTimeout(r, durationMs));
        } else {
          await Promise.resolve();
        }
        return { rows: [] };
      },
      release: () => {
        if (!released) {
          this.release(conn);
        }
      },
      isReleased: () => released,
      _setReleased: () => {
        released = true;
      },
      _reset: () => {
        released = false;
      },
    };

    return conn;
  }

  async drain() {
    this._closed = true;
    for (const waiter of this._waitQueue) {
      clearTimeout(waiter.timer);
      waiter.reject(new Error("Pool is draining"));
    }
    this._waitQueue.length = 0;
    this._idleConnections.length = 0;
    this._activeConnections.clear();
  }
}
