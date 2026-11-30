/// <reference lib="webworker" />
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import type { Database, Sqlite3Static } from '@sqlite.org/sqlite-wasm';
import type { DbEngineInfo, SqlParam, SqlRow } from '../db/types';

type WorkerAction = 'init' | 'exec' | 'query' | 'exportDb' | 'importDb';

interface WorkerMessage {
  id: number;
  action: WorkerAction;
  sql?: string;
  params?: SqlParam[];
  bytes?: Uint8Array;
}

interface WorkerReply {
  id: number;
  ok: boolean;
  result?: unknown;
  error?: string;
}

const DB_FILE = '/laundrysuite.sqlite3';
const IDB_FALLBACK_KEY = 'laundrysuite_sqlite_snapshot_v1';

let sqlite3: Sqlite3Static | null = null;
let db: Database | null = null;
let backend: DbEngineInfo['backend'] = 'memory';
let poolUtilRef: {
  importDb: (path: string, bytes: Uint8Array) => number;
  exportFile: (path: string) => Uint8Array;
} | null = null;

// wa-sqlite fallback state
let waSqliteApi: {
  sqlite3: {
    open_v2: (name: string) => Promise<number>;
    exec: (db: number, sql: string) => Promise<void>;
    statements: (db: number, sql: string) => AsyncIterable<number>;
    bind_collection: (stmt: number, params: unknown[]) => void;
    step: (stmt: number) => Promise<number>;
    column_count: (stmt: number) => number;
    column_name: (stmt: number, col: number) => string;
    column: (stmt: number, col: number) => unknown;
    close: (db: number) => Promise<void>;
  };
  dbHandle: number;
  vfs: { close?: () => Promise<void> };
} | null = null;

// Simple async mutex to serialize DB operations
let queue: Promise<void> = Promise.resolve();
function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const next = queue.then(fn, fn);
  queue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

function isValidSqliteHeader(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 100) return false;
  const header = 'SQLite format 3\0';
  for (let i = 0; i < header.length; i++) {
    if (bytes[i] !== header.charCodeAt(i)) return false;
  }
  return true;
}

async function initPrimarySqlite(): Promise<DbEngineInfo | null> {
  try {
    const mod = await sqlite3InitModule();
    sqlite3 = mod;

    // 1. Try OPFS SAH Pool (works without COOP/COEP headers on modern Chrome & Safari)
    if (typeof mod.installOpfsSAHPoolVfs === 'function') {
      try {
        const poolUtil = await mod.installOpfsSAHPoolVfs({
          name: 'laundrysuite-opfs-pool',
          initialCapacity: 6,
        });
        poolUtilRef = poolUtil as unknown as typeof poolUtilRef;
        db = new poolUtil.OpfsSAHPoolDb(DB_FILE);
        db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;');
        backend = 'opfs-sahpool';
        return { backend, persisted: true };
      } catch (e) {
        console.warn('OPFS SAHPool unavailable, trying standard OpfsDb:', e);
      }
    }

    // 2. Try standard OPFS VFS
    if (mod.oo1.OpfsDb) {
      try {
        db = new mod.oo1.OpfsDb(DB_FILE, 'c');
        db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;');
        backend = 'opfs';
        return { backend, persisted: true };
      } catch (e) {
        console.warn('Standard OpfsDb unavailable:', e);
      }
    }

    return null;
  } catch (err) {
    console.warn('sqlite3InitModule failed:', err);
    return null;
  }
}

async function initWaSqliteIdb(): Promise<DbEngineInfo | null> {
  try {
    const [{ default: SQLiteESMFactory }, SQLite, { IDBBatchAtomicVFS }] = await Promise.all([
      import('wa-sqlite/dist/wa-sqlite-async.mjs'),
      import('wa-sqlite'),
      import('wa-sqlite/src/examples/IDBBatchAtomicVFS.js'),
    ]);

    const module = await SQLiteESMFactory();
    const api = SQLite.Factory(module);
    const vfs = await IDBBatchAtomicVFS.create('laundrysuite-idb', module);
    api.vfs_register(vfs, true);
    const dbHandle = await api.open_v2('laundrysuite.sqlite3');
    await api.exec(dbHandle, 'PRAGMA foreign_keys = ON;');

    waSqliteApi = {
      sqlite3: api as unknown as NonNullable<typeof waSqliteApi>['sqlite3'],
      dbHandle,
      vfs,
    };
    backend = 'wa-sqlite-idb';
    return { backend, persisted: true };
  } catch (err) {
    console.warn('wa-sqlite IDB fallback failed:', err);
    return null;
  }
}

async function initMemoryFallback(): Promise<DbEngineInfo> {
  if (!sqlite3) {
    sqlite3 = await sqlite3InitModule();
  }
  db = new sqlite3.oo1.DB(':memory:', 'c');
  db.exec('PRAGMA foreign_keys = ON;');
  backend = 'memory';
  return { backend, persisted: false };
}

async function handleInit(): Promise<DbEngineInfo> {
  if (db || waSqliteApi) {
    return { backend, persisted: backend !== 'memory' };
  }
  const primary = await initPrimarySqlite();
  if (primary) return primary;

  const wa = await initWaSqliteIdb();
  if (wa) return wa;

  return initMemoryFallback();
}

async function handleExec(sql: string, params: SqlParam[] = []): Promise<void> {
  if (db) {
    if (params.length === 0) {
      db.exec(sql);
    } else {
      db.exec({ sql, bind: params });
    }
    return;
  }

  if (waSqliteApi) {
    const { sqlite3: api, dbHandle } = waSqliteApi;
    if (params.length === 0) {
      await api.exec(dbHandle, sql);
      return;
    }
    for await (const stmt of api.statements(dbHandle, sql)) {
      api.bind_collection(stmt, params);
      await api.step(stmt);
    }
    return;
  }

  throw new Error('Database belum diinisialisasi.');
}

async function handleQuery(sql: string, params: SqlParam[] = []): Promise<SqlRow[]> {
  if (db) {
    const rows: SqlRow[] = [];
    db.exec({
      sql,
      bind: params.length > 0 ? params : undefined,
      rowMode: 'object',
      callback: (row) => {
        rows.push(row as unknown as SqlRow);
      },
    });
    return rows;
  }

  if (waSqliteApi) {
    const { sqlite3: api, dbHandle } = waSqliteApi;
    const rows: SqlRow[] = [];
    const SQLITE_ROW = 100;
    for await (const stmt of api.statements(dbHandle, sql)) {
      if (params.length > 0) {
        api.bind_collection(stmt, params);
      }
      const cols = api.column_count(stmt);
      const colNames = Array.from({ length: cols }, (_, i) => api.column_name(stmt, i));
      while ((await api.step(stmt)) === SQLITE_ROW) {
        const row: SqlRow = {};
        for (let i = 0; i < cols; i++) {
          row[colNames[i]] = api.column(stmt, i);
        }
        rows.push(row);
      }
    }
    return rows;
  }

  throw new Error('Database belum diinisialisasi.');
}

async function handleExportDb(): Promise<Uint8Array> {
  if (db && sqlite3) {
    try {
      const exported = sqlite3.capi.sqlite3_js_db_export(db.pointer!);
      return new Uint8Array(exported);
    } catch {
      if (poolUtilRef) {
        return new Uint8Array(poolUtilRef.exportFile(DB_FILE));
      }
    }
  }

  if (waSqliteApi) {
    // Serialize via in-memory SQLite export if needed, or read from IDB
    // Fallback: build SQLite binary by copying tables via sqlite3-wasm if available
    if (!sqlite3) {
      sqlite3 = await sqlite3InitModule();
    }
    const memDb = new sqlite3.oo1.DB(':memory:', 'c');
    try {
      const tables = await handleQuery(
        `SELECT name, sql FROM sqlite_master WHERE type IN ('table', 'index') AND name NOT LIKE 'sqlite_%'`,
      );
      for (const t of tables) {
        if (typeof t.sql === 'string' && t.sql.trim()) {
          memDb.exec(t.sql);
        }
      }
      const tableNames = (await handleQuery(
        `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`,
      )) as Array<{ name: string }>;
      for (const { name } of tableNames) {
        const rows = await handleQuery(`SELECT * FROM "${name}"`);
        if (rows.length === 0) continue;
        const cols = Object.keys(rows[0]);
        const placeholders = cols.map(() => '?').join(',');
        const insertSql = `INSERT INTO "${name}" (${cols.map((c) => `"${c}"`).join(',')}) VALUES (${placeholders})`;
        memDb.exec('BEGIN;');
        for (const r of rows) {
          memDb.exec({ sql: insertSql, bind: cols.map((c) => r[c] as never) });
        }
        memDb.exec('COMMIT;');
      }
      const exported = sqlite3.capi.sqlite3_js_db_export(memDb.pointer!);
      return new Uint8Array(exported);
    } finally {
      memDb.close();
    }
  }

  throw new Error('Export database tidak didukung pada backend ini.');
}

async function handleImportDb(bytes: Uint8Array): Promise<void> {
  if (!isValidSqliteHeader(bytes)) {
    throw new Error('File bukan database SQLite yang valid.');
  }

  // Verify integrity in memory first
  if (!sqlite3) {
    sqlite3 = await sqlite3InitModule();
  }
  const verifyDb = new sqlite3.oo1.DB(':memory:', 'c');
  try {
    const pData = sqlite3.wasm.allocFromTypedArray(bytes);
    const rc = sqlite3.capi.sqlite3_deserialize(
      verifyDb.pointer!,
      'main',
      pData,
      bytes.byteLength,
      bytes.byteLength,
      sqlite3.capi.SQLITE_DESERIALIZE_FREEONCLOSE | sqlite3.capi.SQLITE_DESERIALIZE_RESIZEABLE,
    );
    if (rc !== 0) {
      throw new Error('Gagal membaca struktur file database.');
    }
    const checkRows: SqlRow[] = [];
    verifyDb.exec({
      sql: 'PRAGMA quick_check;',
      rowMode: 'object',
      callback: (r) => {
        checkRows.push(r as unknown as SqlRow);
      },
    });
    const firstVal = Object.values(checkRows[0] ?? {})[0];
    if (firstVal !== 'ok') {
      throw new Error('File database rusak atau korup.');
    }
  } finally {
    verifyDb.close();
  }

  if (backend === 'opfs-sahpool' && poolUtilRef && db) {
    db.close();
    poolUtilRef.importDb(DB_FILE, bytes);
    const PoolDb = (poolUtilRef as unknown as { OpfsSAHPoolDb: new (f: string) => Database })
      .OpfsSAHPoolDb;
    db = new PoolDb(DB_FILE);
    db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;');
    return;
  }

  if (backend === 'opfs' && sqlite3?.oo1.OpfsDb && db) {
    db.close();
    await sqlite3.oo1.OpfsDb.importDb(DB_FILE, bytes);
    db = new sqlite3.oo1.OpfsDb(DB_FILE, 'c');
    db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;');
    return;
  }

  if (backend === 'memory' && sqlite3 && db) {
    db.close();
    const newDb = new sqlite3.oo1.DB(':memory:', 'c');
    const pData = sqlite3.wasm.allocFromTypedArray(bytes);
    sqlite3.capi.sqlite3_deserialize(
      newDb.pointer!,
      'main',
      pData,
      bytes.byteLength,
      bytes.byteLength,
      sqlite3.capi.SQLITE_DESERIALIZE_FREEONCLOSE | sqlite3.capi.SQLITE_DESERIALIZE_RESIZEABLE,
    );
    db = newDb;
    return;
  }

  if (waSqliteApi && sqlite3) {
    // Copy data from deserialized temp DB into wa-sqlite
    const srcDb = new sqlite3.oo1.DB(':memory:', 'c');
    try {
      const pData = sqlite3.wasm.allocFromTypedArray(bytes);
      sqlite3.capi.sqlite3_deserialize(
        srcDb.pointer!,
        'main',
        pData,
        bytes.byteLength,
        bytes.byteLength,
        sqlite3.capi.SQLITE_DESERIALIZE_FREEONCLOSE | sqlite3.capi.SQLITE_DESERIALIZE_RESIZEABLE,
      );
      const existingTables = (await handleQuery(
        `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`,
      )) as Array<{ name: string }>;
      await handleExec('BEGIN;');
      for (const { name } of existingTables) {
        await handleExec(`DROP TABLE IF EXISTS "${name}";`);
      }
      const ddlRows: Array<{ type: string; name: string; sql: string | null }> = [];
      srcDb.exec({
        sql: `SELECT type, name, sql FROM sqlite_master WHERE type IN ('table', 'index') AND name NOT LIKE 'sqlite_%'`,
        rowMode: 'object',
        callback: (r) => {
          ddlRows.push(r as unknown as { type: string; name: string; sql: string | null });
        },
      });
      for (const ddl of ddlRows) {
        if (ddl.sql) await handleExec(ddl.sql);
      }
      for (const ddl of ddlRows.filter((d) => d.type === 'table')) {
        const rows: SqlRow[] = [];
        srcDb.exec({
          sql: `SELECT * FROM "${ddl.name}"`,
          rowMode: 'object',
          callback: (r) => {
            rows.push(r as unknown as SqlRow);
          },
        });
        if (rows.length === 0) continue;
        const cols = Object.keys(rows[0]);
        const placeholders = cols.map(() => '?').join(',');
        const sql = `INSERT INTO "${ddl.name}" (${cols.map((c) => `"${c}"`).join(',')}) VALUES (${placeholders})`;
        for (const r of rows) {
          await handleExec(
            sql,
            cols.map((c) => (r[c] ?? null) as SqlParam),
          );
        }
      }
      await handleExec('COMMIT;');
      return;
    } catch (err) {
      await handleExec('ROLLBACK;').catch(() => {});
      throw err;
    } finally {
      srcDb.close();
    }
  }

  throw new Error(`Import tidak didukung pada backend ${backend} (${IDB_FALLBACK_KEY}).`);
}

self.onmessage = (event: MessageEvent<WorkerMessage>) => {
  const { id, action, sql, params, bytes } = event.data;

  enqueue(async () => {
    try {
      let result: unknown;
      switch (action) {
        case 'init':
          result = await handleInit();
          break;
        case 'exec':
          await handleExec(sql ?? '', params ?? []);
          result = true;
          break;
        case 'query':
          result = await handleQuery(sql ?? '', params ?? []);
          break;
        case 'exportDb':
          result = await handleExportDb();
          break;
        case 'importDb':
          if (!bytes) throw new Error('Data file kosong.');
          await handleImportDb(bytes);
          result = true;
          break;
        default:
          throw new Error(`Unknown action: ${String(action)}`);
      }
      const reply: WorkerReply = { id, ok: true, result };
      self.postMessage(reply);
    } catch (err) {
      const reply: WorkerReply = {
        id,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
      self.postMessage(reply);
    }
  });
};
