import { blindIndex, encryptField } from '../../common/field-encryption.ts';

// Identity documents accepted at registration (India). The number is stored encrypted; only the
// last 4 characters are ever shown.
export const ID_PROOF_TYPES = ['AADHAAR', 'PAN', 'VOTER_ID', 'PASSPORT', 'DRIVING_LICENCE', 'ABHA', 'OTHER'] as const;
export type IdProofType = (typeof ID_PROOF_TYPES)[number];

const FORMATS: Record<IdProofType, { pattern: RegExp; message: string }> = {
  AADHAAR: { pattern: /^[2-9]\d{11}$/, message: 'Aadhaar is 12 digits and does not start with 0 or 1' },
  PAN: { pattern: /^[A-Z]{5}\d{4}[A-Z]$/, message: 'PAN looks like ABCDE1234F' },
  VOTER_ID: { pattern: /^[A-Z]{3}\d{7}$/, message: 'Voter ID looks like ABC1234567' },
  PASSPORT: { pattern: /^[A-Z]\d{7}$/, message: 'Passport number looks like A1234567' },
  DRIVING_LICENCE: { pattern: /^[A-Z]{2}\d{2}[A-Z0-9]{9,14}$/, message: 'Driving licence looks like MH1420110012345' },
  ABHA: { pattern: /^\d{14}$/, message: 'ABHA number is 14 digits' },
  OTHER: { pattern: /^[A-Z0-9/]{4,30}$/, message: 'Use 4 to 30 letters or numbers' },
};

// Upper-case, without spaces or hyphens: "1234 5678 9012" -> "123456789012".
export function normalizeIdNumber(value: string) {
  return value.toUpperCase().replace(/[\s-]/g, '');
}

// Returns the problem, or null when the number fits the type.
export function idProofProblem(type: IdProofType, number: string): string | null {
  const format = FORMATS[type];
  return format.pattern.test(normalizeIdNumber(number)) ? null : format.message;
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
    idProofNumberEncrypted: encryptField(normalized),
    idProofLast4: normalized.slice(-4),
    idProofHash: idProofHash(proof.type, normalized),
  };
}
