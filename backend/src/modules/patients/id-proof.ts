import { blindIndex, encryptField } from '../../common/field-encryption.ts';

// Identity documents accepted at registration (India). Only the last 4 characters are ever shown.
// Numbers are stored encrypted, except Aadhaar: UIDAI rules restrict storing Aadhaar numbers, so
// for Aadhaar only the last 4 digits and a keyed hash (for duplicate checks) are kept
// (docs/decisions/0008). Aadhaar is never mandatory.
export const ID_PROOF_TYPES = ['AADHAAR', 'PAN', 'VOTER_ID', 'PASSPORT', 'DRIVING_LICENCE', 'ABHA', 'OTHER'] as const;
export type IdProofType = (typeof ID_PROOF_TYPES)[number];

// Types whose full number is never stored, not even encrypted.
const NOT_STORED: ReadonlySet<IdProofType> = new Set(['AADHAAR']);

const FORMATS: Record<IdProofType, { pattern: RegExp; message: string; check?: (n: string) => boolean; checkMessage?: string }> = {
  AADHAAR: {
    pattern: /^[2-9]\d{11}$/,
    message: 'Aadhaar is 12 digits and does not start with 0 or 1',
    check: verhoeffValid,
    checkMessage: 'This Aadhaar number has a typo: its check digit does not match',
  },
  PAN: { pattern: /^[A-Z]{5}\d{4}[A-Z]$/, message: 'PAN looks like ABCDE1234F' },
  VOTER_ID: { pattern: /^[A-Z]{3}\d{7}$/, message: 'Voter ID looks like ABC1234567' },
  PASSPORT: { pattern: /^[A-Z]\d{7}$/, message: 'Passport number looks like A1234567' },
  DRIVING_LICENCE: { pattern: /^[A-Z]{2}\d{2}[A-Z0-9]{9,14}$/, message: 'Driving licence looks like MH1420110012345' },
  ABHA: { pattern: /^\d{14}$/, message: 'ABHA number is 14 digits' },
  OTHER: { pattern: /^[A-Z0-9/]{4,30}$/, message: 'Use 4 to 30 letters or numbers' },
};

// Verhoeff checksum, used by Aadhaar's last digit. Catches every single-digit typo and almost
// every swap of two neighbouring digits.
const VERHOEFF_D = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];
const VERHOEFF_P = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];

export function verhoeffValid(digits: string) {
  let c = 0;
  const reversed = [...digits].reverse();
  for (let i = 0; i < reversed.length; i++) c = VERHOEFF_D[c]![VERHOEFF_P[i % 8]![Number(reversed[i])]!]!;
  return c === 0;
}

// Upper-case, without spaces or hyphens: "1234 5678 9012" -> "123456789012".
export function normalizeIdNumber(value: string) {
  return value.toUpperCase().replace(/[\s-]/g, '');
}

// Returns the problem, or null when the number fits the type.
export function idProofProblem(type: IdProofType, number: string): string | null {
  const format = FORMATS[type];
  const normalized = normalizeIdNumber(number);
  if (!format.pattern.test(normalized)) return format.message;
  if (format.check && !format.check(normalized)) return format.checkMessage ?? format.message;
  return null;
}

export function idProofHash(type: IdProofType, number: string) {
  return blindIndex(`${type}:${normalizeIdNumber(number)}`);
}

// The columns to store for an ID proof, or all nulls to clear it.
export function idProofColumns(proof: { type: IdProofType; number: string } | null) {
  if (!proof) return { idProofType: null, idProofNumberEncrypted: null, idProofLast4: null, idProofHash: null };
  const normalized = normalizeIdNumber(proof.number);
  return {
    idProofType: proof.type,
    idProofNumberEncrypted: NOT_STORED.has(proof.type) ? null : encryptField(normalized),
    idProofLast4: normalized.slice(-4),
    idProofHash: idProofHash(proof.type, normalized),
  };
}
