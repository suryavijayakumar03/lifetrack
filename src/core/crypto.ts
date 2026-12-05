/**
 * Passphrase-encrypted backups using only the browser's Web Crypto API.
 * KDF: PBKDF2-HMAC-SHA-256 (600,000 iterations, 16-byte random salt)
 * Cipher: AES-256-GCM (authenticated encryption, 12-byte random IV)
 * The header is bound to the ciphertext as additional authenticated data so
 * tampering with any field causes decryption to fail.
 * The passphrase is never stored anywhere.
 */

export const BACKUP_FORMAT = 'lifetrack-backup';
export const BACKUP_ENVELOPE_VERSION = 1;
export const DEFAULT_ITERATIONS = 600_000;
export const MAX_BACKUP_BYTES = 50 * 1024 * 1024;

export interface BackupEnvelope {
  format: typeof BACKUP_FORMAT;
  version: number;
  createdAt: string;
  kdf: { name: 'PBKDF2'; hash: 'SHA-256'; iterations: number; salt: string };
  cipher: { name: 'AES-GCM'; iv: string };
  ciphertext: string;
}

export class BackupError extends Error {
  constructor(
    public code: 'too_large' | 'not_backup' | 'unsupported_version' | 'wrong_passphrase_or_corrupt' | 'corrupt' | 'weak_passphrase',
    message?: string,
  ) {
    super(message ?? code);
  }
}

function subtle(): SubtleCrypto {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new Error('Web Crypto is not available in this browser.');
  return s;
}

export function b64encode(bytes: Uint8Array): string {
  let s = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) s += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(s);
}

export function b64decode(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function aad(e: Pick<BackupEnvelope, 'format' | 'version' | 'kdf' | 'cipher' | 'createdAt'>): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode([e.format, e.version, e.createdAt, e.kdf.name, e.kdf.hash, e.kdf.iterations, e.kdf.salt, e.cipher.name, e.cipher.iv].join('|'));
}

async function deriveKey(passphrase: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const base = await subtle().importKey('raw', new TextEncoder().encode(passphrase.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export function passphraseProblem(p: string): string | null {
  if (p.length < 10) return 'passphrase_too_short';
  return null;
}

export async function encryptBackup(plaintext: string, passphrase: string, iterations = DEFAULT_ITERATIONS): Promise<BackupEnvelope> {
  if (passphraseProblem(passphrase)) throw new BackupError('weak_passphrase');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const header = {
    format: BACKUP_FORMAT,
    version: BACKUP_ENVELOPE_VERSION,
    createdAt: new Date().toISOString(),
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations, salt: b64encode(salt) },
    cipher: { name: 'AES-GCM', iv: b64encode(iv) },
  } as const;
  const key = await deriveKey(passphrase, salt, iterations);
  const ct = await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: aad(header) }, key, new TextEncoder().encode(plaintext));
  return { ...header, ciphertext: b64encode(new Uint8Array(ct)) };
}

/** Parse and structurally validate an envelope from untrusted file text. */
export function parseEnvelope(text: string): BackupEnvelope {
  if (text.length > MAX_BACKUP_BYTES * 1.4) throw new BackupError('too_large');
  let obj: unknown;
  try {
    obj = JSON.parse(text);
  } catch {
    throw new BackupError('not_backup');
  }
  const e = obj as Partial<BackupEnvelope>;
  if (!e || typeof e !== 'object' || e.format !== BACKUP_FORMAT) throw new BackupError('not_backup');
  if (e.version !== BACKUP_ENVELOPE_VERSION) throw new BackupError('unsupported_version');
  const k = e.kdf;
  const c = e.cipher;
  if (
    !k || k.name !== 'PBKDF2' || k.hash !== 'SHA-256' || typeof k.iterations !== 'number' || k.iterations < 100_000 || k.iterations > 10_000_000 ||
    typeof k.salt !== 'string' || !c || c.name !== 'AES-GCM' || typeof c.iv !== 'string' || typeof e.ciphertext !== 'string' || typeof e.createdAt !== 'string'
  )
    throw new BackupError('corrupt');
  return e as BackupEnvelope;
}

export async function decryptBackup(env: BackupEnvelope, passphrase: string): Promise<string> {
  let salt: Uint8Array<ArrayBuffer>, iv: Uint8Array<ArrayBuffer>, ct: Uint8Array<ArrayBuffer>;
  try {
    salt = b64decode(env.kdf.salt);
    iv = b64decode(env.cipher.iv);
    ct = b64decode(env.ciphertext);
  } catch {
    throw new BackupError('corrupt');
  }
  if (salt.length !== 16 || iv.length !== 12) throw new BackupError('corrupt');
  const key = await deriveKey(passphrase, salt, env.kdf.iterations);
  try {
    const pt = await subtle().decrypt({ name: 'AES-GCM', iv, additionalData: aad(env) }, key, ct);
    return new TextDecoder('utf-8', { fatal: true }).decode(pt);
  } catch {
    throw new BackupError('wrong_passphrase_or_corrupt');
  }
}
