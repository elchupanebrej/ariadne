/**
 * Mock database connection pool for dg2-pool-leak evaluation scenario.
 * Simulates connection acquisition, release, pool limit, and connection acquisition timeouts.
 */

export interface PoolConfig {
  connectionLimit?: number;
  maxConnections?: number;
  connectionTimeoutMillis?: number;
}

export interface Connection {
  id: string;
  query(sql: string, durationMs?: number): Promise<{ rows: unknown[] }>;
  release(): void;
  isReleased(): boolean;
}

export class MockDatabasePool {
  private readonly _connectionLimit: number;
  private readonly _connectionTimeoutMillis: number;
  private readonly _activeConnections = new Set<Connection>();
  private readonly _idleConnections: Connection[] = [];
  private readonly _waitQueue: Array<{
    resolve: (conn: Connection) => void;
    reject: (err: Error) => void;
    timer: NodeJS.Timeout;
  }> = [];
  private _connectionCounter = 0;
  private _closed = false;

  constructor(config?: PoolConfig) {
    this._connectionLimit = config?.connectionLimit ?? config?.maxConnections ?? 10;
    this._connectionTimeoutMillis = config?.connectionTimeoutMillis ?? 1000;
  }

  get connectionLimit(): number {
    return this._connectionLimit;
  }

  get connectionTimeoutMillis(): number {
    return this._connectionTimeoutMillis;
  }

  get activeCount(): number {
    return this._activeConnections.size;
  }

  get idleCount(): number {
    return this._idleConnections.length;
  }

  get totalCount(): number {
    return this.activeCount + this.idleCount;
  }

  get queueLength(): number {
    return this._waitQueue.length;
  }

  async acquire(): Promise<Connection> {
    if (this._closed) {
      throw new Error("Cannot acquire connection: pool is closed");
    }

    // 1. Reuse existing idle connection if available
    while (this._idleConnections.length > 0) {
      const conn = this._idleConnections.pop()!;
      (conn as { _reset?: () => void })._reset?.();
      this._activeConnections.add(conn);
      return conn;
    }

    // 2. Allocate new connection if under pool limit
    if (this.totalCount < this._connectionLimit) {
      const conn = this.createConnection();
      this._activeConnections.add(conn);
      return conn;
    }

    // 3. Pool capacity reached: wait in queue until connection is released or timeout expires
    return new Promise<Connection>((resolve, reject) => {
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

  release(connection: Connection): void {
    if (!this._activeConnections.has(connection)) {
      // Already released or invalid connection handle
      return;
    }

    this._activeConnections.delete(connection);
    (connection as { _setReleased?: () => void })._setReleased?.();

    if (this._closed) {
      return;
    }

    if (this._waitQueue.length > 0) {
      const next = this._waitQueue.shift()!;
      clearTimeout(next.timer);
      (connection as { _reset?: () => void })._reset?.();
      this._activeConnections.add(connection);
      next.resolve(connection);
    } else {
      this._idleConnections.push(connection);
    }
  }

  private createConnection(): Connection {
    const id = `conn-${++this._connectionCounter}`;
    let released = false;

    const conn: Connection = {
      id,
      query: async (_sql: string, durationMs = 0) => {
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
    };

    (conn as { _setReleased?: () => void })._setReleased = () => {
      released = true;
    };
    (conn as { _reset?: () => void })._reset = () => {
      released = false;
    };

    return conn;
  }

  async drain(): Promise<void> {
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
