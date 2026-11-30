import crypto from 'node:crypto';
import nacl from 'tweetnacl';

// Default dev secret key matching LICENSE_PUBLIC_KEY_B64 in src/features/lisensi/licenseService.ts.
// Untuk produksi, ganti via env LAUNDRY_SECRET_KEY atau --secret.
const DEFAULT_SECRET_B64 =
  'KNhyV6dzipKLemE3Brzx0GBI8jbLXIAcpgBn2l8U/9dUVLp6659bySAnw7j/RSR6ThlBgtV6l3NDq3jBefujCg==';

function toBase64Url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const args = process.argv.slice(2);
const getArg = (flag) => {
  const idx = args.indexOf(flag);
  return idx >= 0 ? args[idx + 1] : undefined;
};

const plan = getArg('--plan') || 'monthly';
const deviceId = getArg('--device');
const secretB64 = getArg('--secret') || process.env.LAUNDRY_SECRET_KEY || DEFAULT_SECRET_B64;

const durations = {
  monthly: 30,
  yearly: 365,
  lifetime: 0,
};

if (!(plan in durations)) {
  console.error('Plan harus salah satu dari: monthly, yearly, lifetime');
  process.exit(1);
}

const payload = {
  plan,
  durationDays: durations[plan],
  ...(deviceId ? { deviceId: deviceId.trim() } : {}),
  issuedAt: Date.now(),
  tokenId: crypto.randomBytes(6).toString('hex'),
};

const payloadBytes = new TextEncoder().encode(JSON.stringify(payload));
const secretBytes = Uint8Array.from(Buffer.from(secretB64, 'base64'));
const sigBytes = nacl.sign.detached(payloadBytes, secretBytes);

const token = `KL-${toBase64Url(payloadBytes)}.${toBase64Url(sigBytes)}`;
console.log('Payload:', JSON.stringify(payload));
console.log('\nToken Lisensi:');
console.log(token);
