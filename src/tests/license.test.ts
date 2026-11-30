import { describe, expect, it } from 'vitest';
import nacl from 'tweetnacl';
import {
  uint8ArrayToBase64Url,
  verifyLicenseToken,
} from '../features/lisensi/licenseService';

function signTestToken(
  payload: Record<string, unknown>,
  secretKey: Uint8Array,
): string {
  const payloadBytes = new TextEncoder().encode(JSON.stringify(payload));
  const sigBytes = nacl.sign.detached(payloadBytes, secretKey);
  return `KL-${uint8ArrayToBase64Url(payloadBytes)}.${uint8ArrayToBase64Url(sigBytes)}`;
}

describe('Ed25519 license token verification', () => {
  const kp = nacl.sign.keyPair();
  const pubB64 = btoa(String.fromCharCode(...kp.publicKey));

  it('accepts a valid signed token', () => {
    const token = signTestToken(
      {
        plan: 'yearly',
        durationDays: 365,
        deviceId: 'LS-ABC12345',
        issuedAt: Date.now(),
        tokenId: 'tok_001',
      },
      kp.secretKey,
    );

    const res = verifyLicenseToken(token, 'LS-ABC12345', pubB64);
    expect(res.valid).toBe(true);
    if (res.valid) {
      expect(res.payload.plan).toBe('yearly');
      expect(res.payload.durationDays).toBe(365);
    }
  });

  it('rejects a tampered token', () => {
    const token = signTestToken(
      {
        plan: 'monthly',
        durationDays: 30,
        issuedAt: Date.now(),
        tokenId: 'tok_002',
      },
      kp.secretKey,
    );
    const tampered = `${token.slice(0, -3)}xxx`;
    const res = verifyLicenseToken(tampered, 'LS-ABC12345', pubB64);
    expect(res.valid).toBe(false);
  });

  it('rejects a token bound to a different deviceId', () => {
    const token = signTestToken(
      {
        plan: 'lifetime',
        durationDays: 0,
        deviceId: 'LS-OTHER999',
        issuedAt: Date.now(),
        tokenId: 'tok_003',
      },
      kp.secretKey,
    );
    const res = verifyLicenseToken(token, 'LS-ABC12345', pubB64);
    expect(res.valid).toBe(false);
  });
});
