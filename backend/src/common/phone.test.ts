import { describe, expect, it } from 'vitest';
import { normalizeIndianPhone } from './phone.ts';

describe('normalizeIndianPhone', () => {
  it.each([
    ['98765 43210', '9876543210'],
    ['+91-98765-43210', '9876543210'],
    ['+91 98765 43210', '9876543210'],
    ['098765 43210', '09876543210'],
    ['0091 9876543210', '9876543210'],
    ['080 2345 6789', '08023456789'],
  ])('accepts %s', (input, expected) => {
    expect(normalizeIndianPhone(input)).toBe(expected);
  });

  it.each(['12345', '5876543210', '98765432101', 'phone', '+1 415 555 0100'])('rejects %s', (input) => {
    expect(normalizeIndianPhone(input)).toBeNull();
  });
});
