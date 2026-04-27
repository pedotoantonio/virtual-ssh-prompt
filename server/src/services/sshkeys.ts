/**
 * SSH Key Generation Service
 * Generate RSA, ED25519, ECDSA SSH keys
 */

import { generateKeyPair, createPublicKey, createPrivateKey } from 'crypto';
import { promisify } from 'util';

const generateKeyPairAsync = promisify(generateKeyPair);

export type SSHKeyType = 'rsa' | 'ed25519' | 'ecdsa';

export interface GeneratedKey {
  publicKey: string;
  privateKey: string;
  fingerprint: string;
  keyType: SSHKeyType;
  keyBits: number | null;
}

/**
 * Generate SSH key pair
 */
export async function generateSSHKey(
  type: SSHKeyType,
  bits: number = 4096,
  passphrase?: string,
  comment?: string
): Promise<GeneratedKey> {
  let keyPair: { publicKey: string; privateKey: string };
  let keyBits: number | null = null;

  switch (type) {
    case 'rsa':
      keyBits = bits;
      keyPair = await generateKeyPairAsync('rsa', {
        modulusLength: bits,
        publicKeyEncoding: {
          type: 'pkcs1',
          format: 'pem',
        },
        privateKeyEncoding: {
          type: 'pkcs8',
          format: 'pem',
          cipher: passphrase ? 'aes-256-cbc' : undefined,
          passphrase: passphrase || undefined,
        },
      });
      break;

    case 'ed25519':
      keyPair = await generateKeyPairAsync('ed25519', {
        publicKeyEncoding: {
          type: 'spki',
          format: 'pem',
        },
        privateKeyEncoding: {
          type: 'pkcs8',
          format: 'pem',
          cipher: passphrase ? 'aes-256-cbc' : undefined,
          passphrase: passphrase || undefined,
        },
      });
      break;

    case 'ecdsa':
      keyBits = 256; // P-256 curve
      keyPair = await generateKeyPairAsync('ec', {
        namedCurve: 'P-256',
        publicKeyEncoding: {
          type: 'spki',
          format: 'pem',
        },
        privateKeyEncoding: {
          type: 'pkcs8',
          format: 'pem',
          cipher: passphrase ? 'aes-256-cbc' : undefined,
          passphrase: passphrase || undefined,
        },
      });
      break;

    default:
      throw new Error(`Unsupported key type: ${type}`);
  }

  // Convert PEM to SSH format
  const sshPublicKey = pemToSSH(keyPair.publicKey, type, comment);

  // Calculate fingerprint
  const fingerprint = calculateFingerprint(keyPair.publicKey, type);

  return {
    publicKey: sshPublicKey,
    privateKey: keyPair.privateKey,
    fingerprint,
    keyType: type,
    keyBits,
  };
}

/**
 * Convert PEM public key to SSH format
 */
function pemToSSH(pemPublicKey: string, type: SSHKeyType, comment?: string): string {
  const publicKey = createPublicKey(pemPublicKey);
  const keyExport = publicKey.export({ type: 'spki', format: 'der' });

  // SSH public key format depends on key type
  let sshKeyType: string;
  let keyBlob: Buffer;

  switch (type) {
    case 'rsa':
      sshKeyType = 'ssh-rsa';
      keyBlob = createRSABlob(keyExport);
      break;
    case 'ed25519':
      sshKeyType = 'ssh-ed25519';
      keyBlob = createED25519Blob(keyExport);
      break;
    case 'ecdsa':
      sshKeyType = 'ecdsa-sha2-nistp256';
      keyBlob = createECDSABlob(keyExport);
      break;
    default:
      throw new Error(`Unsupported key type: ${type}`);
  }

  const base64Key = keyBlob.toString('base64');
  const sshKey = `${sshKeyType} ${base64Key}`;

  return comment ? `${sshKey} ${comment}` : sshKey;
}

/**
 * Create RSA SSH blob
 */
function createRSABlob(derKey: Buffer): Buffer {
  // Parse DER to extract e and n
  // This is a simplified extraction - in production use a proper ASN.1 parser
  const publicKey = createPublicKey({ key: derKey, format: 'der', type: 'spki' });
  const jwk = publicKey.export({ format: 'jwk' });

  const e = Buffer.from(jwk.e as string, 'base64url');
  const n = Buffer.from(jwk.n as string, 'base64url');

  // Add leading zero if high bit is set (to prevent interpretation as negative)
  const ePadded = e[0] & 0x80 ? Buffer.concat([Buffer.from([0]), e]) : e;
  const nPadded = n[0] & 0x80 ? Buffer.concat([Buffer.from([0]), n]) : n;

  const keyType = Buffer.from('ssh-rsa');

  // Build SSH blob: length + data for each component
  const parts: Buffer[] = [];

  // Key type
  const keyTypeLen = Buffer.alloc(4);
  keyTypeLen.writeUInt32BE(keyType.length);
  parts.push(keyTypeLen, keyType);

  // e
  const eLen = Buffer.alloc(4);
  eLen.writeUInt32BE(ePadded.length);
  parts.push(eLen, ePadded);

  // n
  const nLen = Buffer.alloc(4);
  nLen.writeUInt32BE(nPadded.length);
  parts.push(nLen, nPadded);

  return Buffer.concat(parts);
}

/**
 * Create ED25519 SSH blob
 */
function createED25519Blob(derKey: Buffer): Buffer {
  const publicKey = createPublicKey({ key: derKey, format: 'der', type: 'spki' });
  const rawKey = publicKey.export({ format: 'jwk' });
  const keyData = Buffer.from(rawKey.x as string, 'base64url');

  const keyType = Buffer.from('ssh-ed25519');

  const parts: Buffer[] = [];

  // Key type
  const keyTypeLen = Buffer.alloc(4);
  keyTypeLen.writeUInt32BE(keyType.length);
  parts.push(keyTypeLen, keyType);

  // Key data
  const keyDataLen = Buffer.alloc(4);
  keyDataLen.writeUInt32BE(keyData.length);
  parts.push(keyDataLen, keyData);

  return Buffer.concat(parts);
}

/**
 * Create ECDSA SSH blob
 */
function createECDSABlob(derKey: Buffer): Buffer {
  const publicKey = createPublicKey({ key: derKey, format: 'der', type: 'spki' });
  const jwk = publicKey.export({ format: 'jwk' });

  const x = Buffer.from(jwk.x as string, 'base64url');
  const y = Buffer.from(jwk.y as string, 'base64url');

  // EC point in uncompressed format: 0x04 || x || y
  const ecPoint = Buffer.concat([Buffer.from([0x04]), x, y]);

  const keyType = Buffer.from('ecdsa-sha2-nistp256');
  const curveName = Buffer.from('nistp256');

  const parts: Buffer[] = [];

  // Key type
  const keyTypeLen = Buffer.alloc(4);
  keyTypeLen.writeUInt32BE(keyType.length);
  parts.push(keyTypeLen, keyType);

  // Curve name
  const curveNameLen = Buffer.alloc(4);
  curveNameLen.writeUInt32BE(curveName.length);
  parts.push(curveNameLen, curveName);

  // EC point
  const ecPointLen = Buffer.alloc(4);
  ecPointLen.writeUInt32BE(ecPoint.length);
  parts.push(ecPointLen, ecPoint);

  return Buffer.concat(parts);
}

/**
 * Calculate SSH key fingerprint (SHA256)
 */
function calculateFingerprint(pemPublicKey: string, type: SSHKeyType): string {
  const crypto = require('crypto');
  const publicKey = createPublicKey(pemPublicKey);

  let keyBlob: Buffer;
  const keyExport = publicKey.export({ type: 'spki', format: 'der' });

  switch (type) {
    case 'rsa':
      keyBlob = createRSABlob(keyExport);
      break;
    case 'ed25519':
      keyBlob = createED25519Blob(keyExport);
      break;
    case 'ecdsa':
      keyBlob = createECDSABlob(keyExport);
      break;
    default:
      throw new Error(`Unsupported key type: ${type}`);
  }

  const hash = crypto.createHash('sha256').update(keyBlob).digest('base64');
  // Remove trailing = padding for standard SSH fingerprint format
  return `SHA256:${hash.replace(/=+$/, '')}`;
}

/**
 * Validate SSH private key
 */
export function validatePrivateKey(privateKey: string, passphrase?: string): boolean {
  try {
    createPrivateKey({
      key: privateKey,
      passphrase: passphrase || undefined,
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Get public key from private key
 */
export function getPublicKeyFromPrivate(
  privateKey: string,
  type: SSHKeyType,
  passphrase?: string,
  comment?: string
): string {
  const privKey = createPrivateKey({
    key: privateKey,
    passphrase: passphrase || undefined,
  });

  const publicKey = createPublicKey(privKey);
  const pemPublicKey = publicKey.export({ type: 'spki', format: 'pem' }) as string;

  return pemToSSH(pemPublicKey, type, comment);
}
