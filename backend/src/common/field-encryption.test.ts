import { describe, expect, it } from 'vitest';
import { blindIndex, decryptField, encryptField } from './field-encryption.ts';

describe('field encryption', () => {
  it('round-trips and never stores the plain value', () => {
    const stored = encryptField('234567890123');
    expect(stored.startsWith('v1.')).toBe(true);
    expect(stored).not.toContain('234567890123');
    expect(decryptField(stored)).toBe('234567890123');
  });

  it('uses a fresh IV, so equal values encrypt differently', () => {
    expect(encryptField('ABCDE1234F')).not.toBe(encryptField('ABCDE1234F'));
  });

  it('rejects tampered ciphertext', () => {
    const [v, iv, tag, data] = encryptField('ABCDE1234F').split('.');
    // Change the first character: the last one may only carry base64 padding bits.
    const flipped = (data!.startsWith('A') ? 'B' : 'A') + data!.slice(1);
    expect(() => decryptField([v, iv, tag, flipped].join('.'))).toThrow();
  });

  it('gives a stable blind index for lookups', () => {
    expect(blindIndex('AADHAAR:234567890123')).toBe(blindIndex('AADHAAR:234567890123'));
    expect(blindIndex('AADHAAR:234567890123')).not.toBe(blindIndex('PAN:234567890123'));
  });
});
