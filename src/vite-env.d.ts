/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare module 'wa-sqlite/src/examples/IDBBatchAtomicVFS.js' {
  import type { SQLiteVFS } from 'wa-sqlite';
  export class IDBBatchAtomicVFS {
    static create(name: string, module: unknown): Promise<SQLiteVFS & { close?: () => Promise<void> }>;
  }
}
