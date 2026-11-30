import { runMigrations } from './migrations';
import type { DbDriver, DbEngineInfo, SqlParam, SqlRow } from './types';

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
}

class WorkerDbClient implements DbDriver {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<number, PendingCall>();
  private initPromise: Promise<DbEngineInfo> | null = null;
  private engineInfo: DbEngineInfo | null = null;
  private txChain: Promise<void> = Promise.resolve();

  private getWorker(): Worker {
    if (!this.worker) {
      this.worker = new Worker(new URL('../workers/sqlite.worker.ts', import.meta.url), {
        type: 'module',
      });
      this.worker.onmessage = (event: MessageEvent<{ id: number; ok: boolean; result?: unknown; error?: string }>) => {
        const { id, ok, result, error } = event.data;
        const call = this.pending.get(id);
        if (!call) return;
        this.pending.delete(id);
        if (ok) {
          call.resolve(result);
        } else {
          call.reject(new Error(error || 'Database error'));
        }
      };
      this.worker.onerror = (err) => {
        console.error('SQLite Worker error:', err);
      };
    }
    return this.worker;
  }

  private callWorker<T>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
    const id = this.nextId++;
    const worker = this.getWorker();
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, {
        resolve: resolve as (v: unknown) => void,
        reject,
      });
      worker.postMessage({ id, action, ...payload });
    });
  }

  async init(): Promise<DbEngineInfo> {
    if (this.engineInfo) return this.engineInfo;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      // Request persistent storage so browser won't evict OPFS/IDB data
      try {
        if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
          await navigator.storage.persist();
        }
      } catch {
        // Ignore if unsupported
      }

      const info = await this.callWorker<DbEngineInfo>('init');
      await runMigrations({
        exec: (sql, params) => this.exec(sql, params),
        query: (sql, params) => this.query(sql, params),
      });
      this.engineInfo = info;
      return info;
    })();

    return this.initPromise;
  }

  getEngineInfo(): DbEngineInfo | null {
    return this.engineInfo;
  }

  async exec(sql: string, params: SqlParam[] = []): Promise<void> {
    await this.callWorker('exec', { sql, params });
  }

  async query<T = SqlRow>(sql: string, params: SqlParam[] = []): Promise<T[]> {
    return this.callWorker<T[]>('query', { sql, params });
  }

  async queryOne<T = SqlRow>(sql: string, params: SqlParam[] = []): Promise<T | null> {
    const rows = await this.query<T>(sql, params);
    return rows.length > 0 ? rows[0] : null;
  }

  async transaction<T>(fn: () => Promise<T>): Promise<T> {
    const run = async () => {
      await this.exec('BEGIN IMMEDIATE;');
      try {
        const result = await fn();
        await this.exec('COMMIT;');
        return result;
      } catch (err) {
        await this.exec('ROLLBACK;').catch(() => {});
        throw err;
      }
    };

    const next = this.txChain.then(run, run);
    this.txChain = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  async exportDb(): Promise<Uint8Array> {
    return this.callWorker<Uint8Array>('exportDb');
  }

  async importDb(bytes: Uint8Array): Promise<void> {
    await this.callWorker('importDb', { bytes });
    // Re-run migrations in case the backup was from an older schema version
    await runMigrations({
      exec: (sql, params) => this.exec(sql, params),
      query: (sql, params) => this.query(sql, params),
    });
  }
}

export const db = new WorkerDbClient();
