import { describe, expect, it } from 'vitest';
import { CURRENT_SCHEMA_VERSION, runMigrations, type RawSqlRunner } from '../db/migrations';
import { buildBackupFilename, isValidSqliteHeader } from '../features/pengaturan/backupService';

describe('DB migrations & backup helpers', () => {
  it('runs migrations cleanly and updates schema_version idempotently', async () => {
    const executedSql: string[] = [];
    let schemaVersion: string | null = null;

    const mockRunner: RawSqlRunner = {
      async exec(sql, params) {
        executedSql.push(sql);
        if (sql.includes("INSERT INTO app_meta (key, value) VALUES ('schema_version'") && params) {
          schemaVersion = String(params[0]);
        }
      },
      async query<T>() {
        if (schemaVersion !== null) {
          return [{ value: schemaVersion }] as T[];
        }
        return [] as T[];
      },
    };

    const v1 = await runMigrations(mockRunner);
    expect(v1).toBe(CURRENT_SCHEMA_VERSION);
    expect(executedSql.some((s) => s.includes('CREATE TABLE IF NOT EXISTS orders'))).toBe(true);

    const countBefore = executedSql.length;
    const v2 = await runMigrations(mockRunner);
    expect(v2).toBe(CURRENT_SCHEMA_VERSION);
    // Second run should only query schema_version, not re-run DDL
    expect(executedSql.length).toBe(countBefore + 1);
  });

  it('validates SQLite magic header and formats backup filename', () => {
    const valid = new Uint8Array(128);
    const magic = 'SQLite format 3\0';
    for (let i = 0; i < magic.length; i++) valid[i] = magic.charCodeAt(i);
    expect(isValidSqliteHeader(valid)).toBe(true);

    const invalid = new Uint8Array(128).fill(65);
    expect(isValidSqliteHeader(invalid)).toBe(false);

    const fname = buildBackupFilename('Berkah Laundry!', new Date('2026-11-30T10:00:00Z').getTime());
    expect(fname).toBe('backup-berkah-laundry-2026-11-30.db');
  });
});
