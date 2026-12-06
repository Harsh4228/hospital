// Human-readable ID sequences. Other modules ask for the next number with
// settingsService.nextId('patient_mrn', ...); admins edit the format in Settings.
//
// `invoice` sequences number GST invoices, which Indian rules limit to 16 characters, unique
// within a financial year. Their defaults restart on 1 April.
export const ID_SEQUENCES = {
  patient_mrn: { label: 'Patient MRN', prefix: 'MRN', resetRule: 'NEVER', padding: 6 },
  opd_visit: { label: 'OPD visit', prefix: 'OPD', resetRule: 'NEVER', padding: 6 },
  ipd_admission: { label: 'IPD admission', prefix: 'IPD', resetRule: 'NEVER', padding: 6 },
  emergency_case: { label: 'Emergency case', prefix: 'ER', resetRule: 'NEVER', padding: 6 },
  mlc: { label: 'Medico-legal case', prefix: 'MLC', resetRule: 'CALENDAR_YEAR', padding: 6 },
  surgery: { label: 'Surgery booking', prefix: 'SRG', resetRule: 'CALENDAR_YEAR', padding: 6 },
  cssd_cycle: { label: 'Sterilisation cycle', prefix: 'CSSD', resetRule: 'CALENDAR_YEAR', padding: 6 },
  bill: { label: 'Bill', prefix: 'BILL', resetRule: 'FINANCIAL_YEAR', padding: 5, invoice: true },
  receipt: { label: 'Receipt', prefix: 'RCPT', resetRule: 'FINANCIAL_YEAR', padding: 6 },
  lab_order: { label: 'Lab order', prefix: 'LAB-ORD', resetRule: 'NEVER', padding: 6 },
  lab_sample: { label: 'Lab sample', prefix: 'LAB', resetRule: 'NEVER', padding: 6 },
  radiology_accession: { label: 'Radiology accession', prefix: 'RAD', resetRule: 'CALENDAR_YEAR', padding: 6 },
  blood_donor: { label: 'Blood donor', prefix: 'BD', resetRule: 'NEVER', padding: 6 },
  blood_bag: { label: 'Blood bag', prefix: 'BAG', resetRule: 'CALENDAR_YEAR', padding: 6 },
  blood_request: { label: 'Blood request', prefix: 'BR', resetRule: 'CALENDAR_YEAR', padding: 6 },
  pharmacy_sale: { label: 'Pharmacy sale', prefix: 'PHS', resetRule: 'FINANCIAL_YEAR', padding: 6, invoice: true },
  pharmacy_purchase: { label: 'Pharmacy goods received', prefix: 'PH-GRN', resetRule: 'FINANCIAL_YEAR', padding: 5 },
  pharmacy_return: { label: 'Pharmacy return', prefix: 'PH-RET', resetRule: 'FINANCIAL_YEAR', padding: 5 },
  pharmacy_adjustment: { label: 'Pharmacy stock adjustment', prefix: 'PH-ADJ', resetRule: 'FINANCIAL_YEAR', padding: 5 },
  pharmacy_indent: { label: 'Pharmacy ward indent', prefix: 'PH-IND', resetRule: 'FINANCIAL_YEAR', padding: 5 },
  pharmacy_supplier_return: { label: 'Pharmacy return to supplier', prefix: 'PH-SRT', resetRule: 'FINANCIAL_YEAR', padding: 5 },
  inventory_purchase: { label: 'Goods received note', prefix: 'GRN', resetRule: 'FINANCIAL_YEAR', padding: 5 },
  inventory_indent: { label: 'Store indent', prefix: 'IND', resetRule: 'FINANCIAL_YEAR', padding: 5 },
  inventory_adjustment: { label: 'Stock adjustment', prefix: 'ADJ', resetRule: 'FINANCIAL_YEAR', padding: 5 },
  visitor_pass: { label: 'Visitor pass', prefix: 'VP', resetRule: 'CALENDAR_YEAR', padding: 6 },
  credit_note: { label: 'Credit note', prefix: 'CN', resetRule: 'FINANCIAL_YEAR', padding: 5, invoice: true },
  inventory_po: { label: 'Purchase order', prefix: 'PO', resetRule: 'FINANCIAL_YEAR', padding: 5 },
  inventory_return: { label: 'Vendor return', prefix: 'VR', resetRule: 'FINANCIAL_YEAR', padding: 5 },
  accounts_voucher: { label: 'Accounts voucher', prefix: 'JV', resetRule: 'FINANCIAL_YEAR', padding: 6 },
  insurance_preauth: { label: 'Insurance pre-authorisation', prefix: 'PA', resetRule: 'CALENDAR_YEAR', padding: 6 },
  insurance_claim: { label: 'Insurance claim', prefix: 'CLM', resetRule: 'CALENDAR_YEAR', padding: 6 },
  asset_tag: { label: 'Asset tag', prefix: 'AST', resetRule: 'NEVER', padding: 6 },
  ambulance_trip: { label: 'Ambulance trip', prefix: 'AMB', resetRule: 'CALENDAR_YEAR', padding: 6 },
  mortuary_case: { label: 'Mortuary case', prefix: 'MRT', resetRule: 'CALENDAR_YEAR', padding: 6 },
  quality_incident: { label: 'Incident report', prefix: 'INC', resetRule: 'CALENDAR_YEAR', padding: 6 },
  hr_payroll_run: { label: 'Payroll run', prefix: 'PAY', resetRule: 'CALENDAR_YEAR', padding: 6 },
} as const satisfies Record<string, { label: string; prefix: string; resetRule: ResetRule; padding: number; invoice?: boolean }>;

export type IdSequenceKey = keyof typeof ID_SEQUENCES;

export const RESET_RULES = ['NEVER', 'CALENDAR_YEAR', 'FINANCIAL_YEAR'] as const;
export type ResetRule = (typeof RESET_RULES)[number];

// GST invoice numbers: at most 16 characters.
export const INVOICE_ID_MAX_LENGTH = 16;

export function isIdSequenceKey(value: string): value is IdSequenceKey {
  return Object.hasOwn(ID_SEQUENCES, value);
}

export const isInvoiceSequence = (key: IdSequenceKey) => 'invoice' in ID_SEQUENCES[key];

export interface IdFormat {
  prefix: string;
  includeYear: boolean;
  padding: number;
  resetRule: ResetRule;
}

// The periods a date falls in, in the hospital's time zone. The financial year runs from
// 1 April and is named by the year it starts in (2026 for 2026-27).
export function periodsAt(timezone: string, at = new Date()) {
  const parts = new Intl.DateTimeFormat('en', { timeZone: timezone, year: 'numeric', month: 'numeric' }).formatToParts(at);
  const year = Number(parts.find((p) => p.type === 'year')!.value);
  const month = Number(parts.find((p) => p.type === 'month')!.value);
  return { calendarYear: year, financialYear: month >= 4 ? year : year - 1 };
}

export type Periods = ReturnType<typeof periodsAt>;

// The period a rule counts in. NEVER still shows the calendar year when the year is included.
export const periodFor = (rule: ResetRule, periods: Periods) => (rule === 'FINANCIAL_YEAR' ? periods.financialYear : periods.calendarYear);

// 2026 for a calendar year, 26-27 for the financial year 2026-27 (short, for the 16-character limit).
function yearLabel(rule: ResetRule, periods: Periods) {
  if (rule !== 'FINANCIAL_YEAR') return String(periods.calendarYear);
  const start = periods.financialYear;
  return `${String(start % 100).padStart(2, '0')}-${String((start + 1) % 100).padStart(2, '0')}`;
}

// MRN-2026-000123, BILL-26-27-00042, or MRN-000123 without the year.
export function formatId(format: IdFormat, value: number, periods: Periods) {
  const number = String(value).padStart(format.padding, '0');
  return format.includeYear ? `${format.prefix}-${yearLabel(format.resetRule, periods)}-${number}` : `${format.prefix}-${number}`;
}

// The number the next ID will use: 1 again if its rule has started a new period since the last one.
export function upcomingValue(row: { resetRule: ResetRule; currentPeriod: number | null; nextValue: number }, periods: Periods) {
  const restarts = row.resetRule !== 'NEVER' && row.currentPeriod !== null && row.currentPeriod !== periodFor(row.resetRule, periods);
  return restarts ? 1 : row.nextValue;
}
