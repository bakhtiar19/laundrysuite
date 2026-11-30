import nacl from 'tweetnacl';

const kp = nacl.sign.keyPair();
console.log('=== Ed25519 Keypair Baru ===');
console.log('PUBLIC_KEY (taruh di src/features/lisensi/licenseService.ts):');
console.log(Buffer.from(kp.publicKey).toString('base64'));
console.log('\nSECRET_KEY (JANGAN dimasukkan ke bundle aplikasi!):');
console.log(Buffer.from(kp.secretKey).toString('base64'));
