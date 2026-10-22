import { describe, expect, it } from 'vitest';
import { idProofColumns, idProofProblem, normalizeIdNumber } from './id-proof.ts';

describe('ID proof rules', () => {
  it('normalizes spacing, hyphens and case', () => {
    expect(normalizeIdNumber('2345 6789-0123')).toBe('234567890123');
    expect(normalizeIdNumber('abcde1234f')).toBe('ABCDE1234F');
  });

  it.each([
    ['AADHAAR', '2345 6789 0123'],
    ['PAN', 'abcde1234f'],
    ['VOTER_ID', 'ABC1234567'],
    ['PASSPORT', 'K1234567'],
    ['DRIVING_LICENCE', 'MH14 20110012345'],
    ['ABHA', '12-3456-7890-1234'],
  ] as const)('accepts a valid %s', (type, number) => {
    expect(idProofProblem(type, number)).toBeNull();
  });

  it.each([
    ['AADHAAR', '1234 5678 9012'],
    ['AADHAAR', '2345 6789'],
    ['PAN', 'ABCD1234F'],
    ['PASSPORT', '12345678'],
  ] as const)('rejects an invalid %s with a hint', (type, number) => {
    expect(idProofProblem(type, number)).toMatch(/\w+/);
  });

  it('stores the number encrypted with only the last 4 in clear', () => {
    const columns = idProofColumns({ type: 'AADHAAR', number: '2345 6789 0123' });
    expect(columns.idProofLast4).toBe('0123');
    expect(columns.idProofNumberEncrypted).not.toContain('234567890123');
    expect(columns.idProofHash).toEqual(expect.any(String));
  });

  it('clears every column when the proof is removed', () => {
    expect(Object.values(idProofColumns(null)).every((v) => v === null)).toBe(true);
  });
});
