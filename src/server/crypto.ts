import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const KEY_FILE = path.join(DATA_DIR, '.app_encryption_key');

let cachedMasterKey: Buffer | null = null;

function ensureMasterKey(): Buffer {
  if (cachedMasterKey) return cachedMasterKey;

  const envHex = (process.env.APP_ENCRYPTION_KEY || process.env.CAREER_OS_SECRET_KEY || '').trim();
  if (envHex) {
    if (/^[0-9a-fA-F]{64}$/.test(envHex)) {
      cachedMasterKey = Buffer.from(envHex, 'hex');
      return cachedMasterKey;
    }
    cachedMasterKey = crypto.createHash('sha256').update(envHex).digest();
    return cachedMasterKey;
  }

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  if (fs.existsSync(KEY_FILE)) {
    const raw = fs.readFileSync(KEY_FILE, 'utf-8').trim();
    if (/^[0-9a-fA-F]{64}$/.test(raw)) {
      cachedMasterKey = Buffer.from(raw, 'hex');
      return cachedMasterKey;
    }
  }

  const generated = crypto.randomBytes(32);
  fs.writeFileSync(KEY_FILE, generated.toString('hex'), { mode: 0o600 });
  cachedMasterKey = generated;
  return cachedMasterKey;
}

export function encryptSecret(plaintext: string): string {
  const key = ensureMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(Buffer.from(plaintext, 'utf-8')), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(blob: string): string {
  if (!blob || !blob.includes(':')) return '';
  const parts = blob.split(':');
  if (parts.length !== 3) return '';
  const [ivHex, tagHex, dataHex] = parts;
  const key = ensureMasterKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf-8');
}

export function encryptSecretJson(payload: Record<string, string>): string {
  return encryptSecret(JSON.stringify(payload));
}

export function decryptSecretJson(blob: string): Record<string, string> {
  const raw = decryptSecret(blob);
  if (!raw) return {};
  return JSON.parse(raw) as Record<string, string>;
}

export function maskSecretValue(value: string): string {
  const clean = (value || '').trim();
  if (!clean) return '';
  if (clean.length <= 4) return '••••';
  return `${'•'.repeat(Math.min(12, clean.length - 4))}${clean.slice(-4)}`;
}
