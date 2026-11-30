import nacl from 'tweetnacl';
import { get as idbGet, set as idbSet } from 'idb-keyval';
import { z } from 'zod';
import { db } from '../../db/client';
import { generateId } from '../../lib/format';

export const LICENSE_PUBLIC_KEY_B64 = 'VFS6euufW8kgJ8O4/0Ukek4ZQYLVepdzQ6t4wXn7owo=';
export const ADMIN_WA_NUMBER = '6281234567890'; // Default admin WA, configurable
export const TRIAL_DURATION_DAYS = 3;
const CLOCK_SKEW_TOLERANCE_MS = 60 * 60 * 1000; // 1 hour

const LS_KEY = 'laundrysuite_license_mirror_v1';
const IDB_KEY = 'laundrysuite_license_mirror_v1';

export const TokenPayloadSchema = z.object({
  plan: z.enum(['monthly', 'yearly', 'lifetime']),
  durationDays: z.number().int().nonnegative(),
  deviceId: z.string().optional(),
  issuedAt: z.number().int().positive(),
  tokenId: z.string().min(4),
});

export type TokenPayload = z.infer<typeof TokenPayloadSchema>;

export interface LicenseStatus {
  mode: 'trial' | 'active' | 'expired' | 'clock_tamper';
  plan: 'trial' | 'monthly' | 'yearly' | 'lifetime';
  deviceId: string;
  expiresAt: number | null; // null for lifetime
  daysLeft: number; // Infinity for lifetime
  isLocked: boolean;
  clockTampered: boolean;
}

interface MirrorMarker {
  deviceId: string;
  trialStartedAt: number;
  trialExpiresAt: number;
  lastSeenTs: number;
  activeExpiresAt: number | null;
  activePlan: 'trial' | 'monthly' | 'yearly' | 'lifetime';
  usedTokenIds: string[];
}

export function base64UrlToUint8Array(str: string): Uint8Array {
  const padLen = (4 - (str.length % 4)) % 4;
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen);
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

export function uint8ArrayToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function verifyLicenseToken(
  rawToken: string,
  currentDeviceId?: string,
  publicKeyB64: string = LICENSE_PUBLIC_KEY_B64,
): { valid: true; payload: TokenPayload } | { valid: false; reason: string } {
  const cleaned = rawToken.trim().replace(/\s+/g, '');
  if (!cleaned.startsWith('KL-')) {
    return { valid: false, reason: 'Format token harus diawali KL-.' };
  }

  const body = cleaned.slice(3);
  const parts = body.split('.');
  if (parts.length !== 2) {
    return { valid: false, reason: 'Format token tidak valid.' };
  }

  try {
    const [payloadB64, sigB64] = parts;
    const payloadBytes = base64UrlToUint8Array(payloadB64);
    const sigBytes = base64UrlToUint8Array(sigB64);
    const pubBytes = Uint8Array.from(atob(publicKeyB64), (c) => c.charCodeAt(0));

    const ok = nacl.sign.detached.verify(payloadBytes, sigBytes, pubBytes);
    if (!ok) {
      return { valid: false, reason: 'Tanda tangan digital token tidak valid.' };
    }

    const jsonStr = new TextDecoder().decode(payloadBytes);
    const parsed = TokenPayloadSchema.safeParse(JSON.parse(jsonStr));
    if (!parsed.success) {
      return { valid: false, reason: 'Isi token tidak sesuai format.' };
    }

    if (parsed.data.deviceId && currentDeviceId && parsed.data.deviceId !== currentDeviceId) {
      return {
        valid: false,
        reason: `Token ini terkunci untuk perangkat ${parsed.data.deviceId}.`,
      };
    }

    return { valid: true, payload: parsed.data };
  } catch {
    return { valid: false, reason: 'Token rusak atau tidak dapat dibaca.' };
  }
}

async function readDbLicenseMap(): Promise<Map<string, string>> {
  const rows = await db.query<{ key: string; value: string }>('SELECT key, value FROM license');
  return new Map(rows.map((r) => [r.key, r.value]));
}

async function writeDbLicenseEntries(entries: Record<string, string>): Promise<void> {
  await db.transaction(async () => {
    for (const [k, v] of Object.entries(entries)) {
      await db.exec(
        `INSERT INTO license (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        [k, v],
      );
    }
  });
}

async function readMirrors(): Promise<MirrorMarker | null> {
  let lsMarker: MirrorMarker | null = null;
  let idbMarker: MirrorMarker | null = null;
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) lsMarker = JSON.parse(raw) as MirrorMarker;
  } catch {
    // ignore
  }
  try {
    const val = await idbGet<MirrorMarker>(IDB_KEY);
    if (val) idbMarker = val;
  } catch {
    // ignore
  }
  if (!lsMarker && !idbMarker) return null;
  if (!lsMarker) return idbMarker;
  if (!idbMarker) return lsMarker;
  // Pick the one with the latest lastSeenTs / earliest trialStartedAt
  return {
    deviceId: lsMarker.deviceId || idbMarker.deviceId,
    trialStartedAt: Math.min(lsMarker.trialStartedAt, idbMarker.trialStartedAt),
    trialExpiresAt: Math.min(lsMarker.trialExpiresAt, idbMarker.trialExpiresAt),
    lastSeenTs: Math.max(lsMarker.lastSeenTs, idbMarker.lastSeenTs),
    activeExpiresAt:
      lsMarker.activeExpiresAt === null || idbMarker.activeExpiresAt === null
        ? null
        : Math.max(lsMarker.activeExpiresAt || 0, idbMarker.activeExpiresAt || 0) || null,
    activePlan:
      lsMarker.activePlan === 'lifetime' || idbMarker.activePlan === 'lifetime'
        ? 'lifetime'
        : lsMarker.activePlan !== 'trial'
          ? lsMarker.activePlan
          : idbMarker.activePlan,
    usedTokenIds: Array.from(new Set([...(lsMarker.usedTokenIds || []), ...(idbMarker.usedTokenIds || [])])),
  };
}

async function writeMirrors(marker: MirrorMarker): Promise<void> {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(marker));
  } catch {
    // ignore
  }
  try {
    await idbSet(IDB_KEY, marker);
  } catch {
    // ignore
  }
}

export async function startTrialIfNeeded(): Promise<void> {
  const map = await readDbLicenseMap();
  const mirror = await readMirrors();
  const now = Date.now();

  if (map.get('trial_started_at')) return;

  const deviceId = map.get('device_id') || mirror?.deviceId || `LS-${generateId().slice(0, 8).toUpperCase()}`;
  const trialStartedAt = mirror?.trialStartedAt ?? now;
  const trialExpiresAt = mirror?.trialExpiresAt ?? trialStartedAt + TRIAL_DURATION_DAYS * 86400_000;
  const lastSeenTs = Math.max(mirror?.lastSeenTs ?? 0, now);

  await writeDbLicenseEntries({
    device_id: deviceId,
    trial_started_at: String(trialStartedAt),
    trial_expires_at: String(trialExpiresAt),
    active_plan: mirror?.activePlan ?? 'trial',
    active_expires_at: mirror?.activeExpiresAt !== undefined && mirror?.activeExpiresAt !== null
      ? String(mirror.activeExpiresAt)
      : '',
    used_token_ids: JSON.stringify(mirror?.usedTokenIds ?? []),
  });

  await db.exec(
    `INSERT INTO app_meta (key, value) VALUES ('last_seen_ts', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [String(lastSeenTs)],
  );

  await writeMirrors({
    deviceId,
    trialStartedAt,
    trialExpiresAt,
    lastSeenTs,
    activeExpiresAt: mirror?.activeExpiresAt ?? null,
    activePlan: mirror?.activePlan ?? 'trial',
    usedTokenIds: mirror?.usedTokenIds ?? [],
  });
}

export async function getLicenseStatus(now: number = Date.now()): Promise<LicenseStatus> {
  await startTrialIfNeeded();

  const map = await readDbLicenseMap();
  const mirror = await readMirrors();
  const metaRow = await db.queryOne<{ value: string }>(
    `SELECT value FROM app_meta WHERE key = 'last_seen_ts'`,
  );

  const deviceId = map.get('device_id') || mirror?.deviceId || 'LS-UNKNOWN';
  const dbLastSeen = Number(metaRow?.value || 0);
  const lastSeenTs = Math.max(dbLastSeen, mirror?.lastSeenTs || 0);

  // Anti-clock-tampering check
  if (lastSeenTs > 0 && now + CLOCK_SKEW_TOLERANCE_MS < lastSeenTs) {
    return {
      mode: 'clock_tamper',
      plan: (map.get('active_plan') as LicenseStatus['plan']) || 'trial',
      deviceId,
      expiresAt: null,
      daysLeft: 0,
      isLocked: true,
      clockTampered: true,
    };
  }

  // Update last_seen_ts monotonically
  const newLastSeen = Math.max(lastSeenTs, now);
  if (newLastSeen > dbLastSeen) {
    await db.exec(
      `INSERT INTO app_meta (key, value) VALUES ('last_seen_ts', ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [String(newLastSeen)],
    );
  }

  const activePlan = (map.get('active_plan') as LicenseStatus['plan']) || 'trial';
  const activeExpiresRaw = map.get('active_expires_at') || '';
  const trialExpiresAt = Number(map.get('trial_expires_at') || mirror?.trialExpiresAt || 0);

  if (mirror) {
    await writeMirrors({
      ...mirror,
      lastSeenTs: newLastSeen,
    });
  }

  if (activePlan === 'lifetime') {
    return {
      mode: 'active',
      plan: 'lifetime',
      deviceId,
      expiresAt: null,
      daysLeft: Infinity,
      isLocked: false,
      clockTampered: false,
    };
  }

  const effectiveExpiresAt =
    activePlan !== 'trial' && activeExpiresRaw
      ? Number(activeExpiresRaw)
      : trialExpiresAt;

  const diffMs = effectiveExpiresAt - now;
  const daysLeft = Math.max(0, Math.ceil(diffMs / 86400_000));
  const isLocked = diffMs <= 0;

  return {
    mode: isLocked ? 'expired' : activePlan === 'trial' ? 'trial' : 'active',
    plan: activePlan,
    deviceId,
    expiresAt: effectiveExpiresAt,
    daysLeft,
    isLocked,
    clockTampered: false,
  };
}

export async function activateLicenseToken(
  rawToken: string,
  now: number = Date.now(),
): Promise<{ ok: true; status: LicenseStatus } | { ok: false; error: string }> {
  const current = await getLicenseStatus(now);
  const verification = verifyLicenseToken(rawToken, current.deviceId);
  if (!verification.valid) {
    return { ok: false, error: verification.reason };
  }

  const { payload } = verification;
  const map = await readDbLicenseMap();
  const mirror = await readMirrors();
  const usedIds: string[] = Array.from(
    new Set([
      ...(JSON.parse(map.get('used_token_ids') || '[]') as string[]),
      ...(mirror?.usedTokenIds || []),
    ]),
  );

  if (usedIds.includes(payload.tokenId)) {
    return { ok: false, error: 'Token ini sudah pernah digunakan di perangkat ini.' };
  }

  const nextUsed = [...usedIds, payload.tokenId];
  let newExpiresAt: number | null = null;
  if (payload.plan !== 'lifetime') {
    const baseTime =
      current.expiresAt && current.expiresAt > now ? current.expiresAt : now;
    newExpiresAt = baseTime + payload.durationDays * 86400_000;
  }

  await writeDbLicenseEntries({
    active_plan: payload.plan,
    active_expires_at: newExpiresAt !== null ? String(newExpiresAt) : '',
    active_token: rawToken.trim(),
    used_token_ids: JSON.stringify(nextUsed),
  });

  if (mirror) {
    await writeMirrors({
      ...mirror,
      activePlan: payload.plan,
      activeExpiresAt: newExpiresAt,
      usedTokenIds: nextUsed,
      lastSeenTs: Math.max(mirror.lastSeenTs, now),
    });
  }

  const updated = await getLicenseStatus(now);
  return { ok: true, status: updated };
}
