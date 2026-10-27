import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto';
import { env } from '../config/env.ts';

// Encryption for sensitive fields at rest (patient ID numbers). AES-256-GCM with a random IV per
// value; the stored text is "v1.<iv>.<tag>.<ciphertext>", base64url, so the key can be rotated
// later by adding a v2.
const VERSION = 'v1';
const masterKey = Buffer.from(env.FIELD_ENCRYPTION_KEY, 'base64');
// Separate keys derived from the one secret, so the search hash never reuses the encryption key.
// The labels keep the product's former name (Hospita) on purpose: they are part of the key, so
// changing them would make every stored ID number unreadable and break exact lookups.
const encryptionKey = Buffer.from(hkdfSync('sha256', masterKey, Buffer.alloc(0), 'hospita:field-encryption', 32));
const hashKey = Buffer.from(hkdfSync('sha256', masterKey, Buffer.alloc(0), 'hospita:blind-index', 32));

export function encryptField(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString('base64url'), tag.toString('base64url'), ciphertext.toString('base64url')].join('.');
}

export function decryptField(stored: string): string {
  const [version, iv, tag, ciphertext] = stored.split('.');
  if (version !== VERSION || !iv || !tag || ciphertext === undefined) throw new Error('Unknown encrypted field format');
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey, Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64url')), decipher.final()]).toString('utf8');
}

// A keyed hash for exact-match lookups (duplicate checks) on an encrypted value. The same input
// always gives the same hash, but the hash cannot be reversed without the key.
export function blindIndex(value: string): string {
  return createHmac('sha256', hashKey).update(value).digest('base64url');
}
