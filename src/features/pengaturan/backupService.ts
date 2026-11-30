import { db } from '../../db/client';

export function isValidSqliteHeader(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 100) return false;
  const magic = 'SQLite format 3\0';
  for (let i = 0; i < magic.length; i++) {
    if (bytes[i] !== magic.charCodeAt(i)) return false;
  }
  return true;
}

export function buildBackupFilename(businessName: string, now: number = Date.now()): string {
  const slug = (businessName || 'laundry')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'laundry';
  const dateStr = new Date(now).toISOString().slice(0, 10);
  return `backup-${slug}-${dateStr}.db`;
}

export async function exportDatabaseBackup(
  businessName: string,
  preferShare: boolean = false,
): Promise<{ filename: string; shared: boolean }> {
  const bytes = await db.exportDb();
  const filename = buildBackupFilename(businessName);
  const now = Date.now();

  await db.exec(
    `INSERT INTO app_meta (key, value) VALUES ('last_backup_at', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [String(now)],
  );

  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/x-sqlite3' });
  const file = new File([blob], filename, { type: 'application/x-sqlite3' });

  if (
    preferShare &&
    typeof navigator !== 'undefined' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    await navigator.share({
      title: 'Backup Database LaundrySuite',
      text: `Backup database ${businessName}`,
      files: [file],
    });
    return { filename, shared: true };
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  return { filename, shared: false };
}

export async function restoreDatabaseBackup(file: File): Promise<void> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (!isValidSqliteHeader(bytes)) {
    throw new Error('File yang dipilih bukan database SQLite yang valid.');
  }
  await db.importDb(bytes);
}
