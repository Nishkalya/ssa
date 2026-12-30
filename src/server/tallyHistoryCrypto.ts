import crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;

// In-memory random fallback key when SMTP_ENCRYPTION_KEY is not set in process.env
let ephemeralFallbackKey: Buffer | null = null;

function resolveEncryptionKey(env: Record<string, string | undefined> = process.env): Buffer {
  const configured = (env.SMTP_ENCRYPTION_KEY || '').trim();
  if (configured.length >= 8) {
    return crypto.createHash('sha256').update(configured, 'utf8').digest();
  }
  if (!ephemeralFallbackKey) {
    ephemeralFallbackKey = crypto.randomBytes(32);
  }
  return ephemeralFallbackKey;
}

export function encryptSecret(
  plaintext: string,
  env: Record<string, string | undefined> = process.env
): string {
  const clean = String(plaintext || '');
  if (!clean) return '';
  const key = resolveEncryptionKey(env);
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(clean, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptSecret(
  ciphertext: string,
  env: Record<string, string | undefined> = process.env
): string {
  const raw = String(ciphertext || '').trim();
  if (!raw) return '';
  const parts = raw.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Invalid encrypted secret format.');
  }
  const [, ivB64, tagB64, dataB64] = parts;
  const iv = Buffer.from(ivB64, 'base64');
  const authTag = Buffer.from(tagB64, 'base64');
  const encrypted = Buffer.from(dataB64, 'base64');
  if (iv.length !== IV_BYTES || authTag.length !== AUTH_TAG_BYTES) {
    throw new Error('Corrupted encrypted secret envelope.');
  }
  const key = resolveEncryptionKey(env);
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString('utf8');
}

const SIMPLE_EMAIL_RE = /^[^\s@<>\r\n]+@[^\s@<>\r\n]+\.[^\s@<>\r\n]{2,}$/;

export function isValidEmailAddress(email: string): boolean {
  const trimmed = String(email || '').trim();
  if (!trimmed || trimmed.length > 254) return false;
  if (/[\r\n]/.test(trimmed)) return false;
  return SIMPLE_EMAIL_RE.test(trimmed);
}

export function sanitizeEmailList(raw: unknown): string[] {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(/[,;\n]+/)
      : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    const clean = String(item || '').trim().toLowerCase();
    if (clean && isValidEmailAddress(clean) && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

export function validateSmtpHost(host: string): { valid: boolean; error?: string } {
  const clean = String(host || '').trim().toLowerCase();
  if (!clean) {
    return { valid: false, error: 'SMTP host is required.' };
  }
  if (/[\r\n\s/\\@]/.test(clean) || clean.length > 253) {
    return { valid: false, error: 'Invalid SMTP hostname format.' };
  }
  // Block cloud metadata & loopback hosts against SSRF
  if (
    clean === 'localhost' ||
    clean === '127.0.0.1' ||
    clean === '::1' ||
    clean === '0.0.0.0' ||
    clean === '169.254.169.254' ||
    clean.startsWith('169.254.') ||
    clean === 'metadata.google.internal' ||
    clean.endsWith('.internal')
  ) {
    return { valid: false, error: 'Loopback and internal metadata hosts are not allowed for SMTP.' };
  }
  return { valid: true };
}
