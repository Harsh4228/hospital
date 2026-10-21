// Human-readable ID sequences. Other modules ask for the next number with
// settingsService.nextId('patient_mrn', ...); admins edit the format in Settings.
export const ID_SEQUENCES = {
  patient_mrn: { label: 'Patient MRN', prefix: 'MRN' },
  opd_visit: { label: 'OPD visit', prefix: 'OPD' },
  ipd_admission: { label: 'IPD admission', prefix: 'IPD' },
  emergency_case: { label: 'Emergency case', prefix: 'ER' },
  bill: { label: 'Bill', prefix: 'BILL' },
  receipt: { label: 'Receipt', prefix: 'RCPT' },
  lab_sample: { label: 'Lab sample', prefix: 'LAB' },
  pharmacy_sale: { label: 'Pharmacy sale', prefix: 'PHS' },
} as const satisfies Record<string, { label: string; prefix: string }>;

export type IdSequenceKey = keyof typeof ID_SEQUENCES;

export function isIdSequenceKey(value: string): value is IdSequenceKey {
  return Object.hasOwn(ID_SEQUENCES, value);
}

export interface IdFormat {
  prefix: string;
  includeYear: boolean;
  padding: number;
}

// MRN-2026-000123, or MRN-000123 without the year.
export function formatId(format: IdFormat, value: number, year: number) {
  const number = String(value).padStart(format.padding, '0');
  return format.includeYear ? `${format.prefix}-${year}-${number}` : `${format.prefix}-${number}`;
}

// The calendar year in the hospital's time zone, so numbering resets at local midnight on 1 Jan.
export function yearIn(timezone: string, at = new Date()) {
  return Number(new Intl.DateTimeFormat('en', { timeZone: timezone, year: 'numeric' }).format(at));
}
