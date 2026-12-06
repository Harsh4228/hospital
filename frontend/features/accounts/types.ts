// API response types for the accounts feature, written to match backend/openapi.yaml.
// Money is in paise.

export const NATURES = ["ASSET", "LIABILITY", "INCOME", "EXPENSE", "EQUITY"] as const;
export type AccountNature = (typeof NATURES)[number];
export const VOUCHER_TYPES = ["RECEIPT", "PAYMENT", "JOURNAL", "CONTRA"] as const;
export type VoucherType = (typeof VOUCHER_TYPES)[number];

export const NATURE_LABELS: Record<AccountNature, string> = { ASSET: "Asset", LIABILITY: "Liability", INCOME: "Income", EXPENSE: "Expense", EQUITY: "Equity" };
export const TYPE_LABELS: Record<VoucherType, string> = { RECEIPT: "Receipt", PAYMENT: "Payment", JOURNAL: "Journal", CONTRA: "Contra" };

export interface AccountGroup {
  id: string;
  code: string;
  name: string;
  nature: AccountNature;
  isSystem: boolean;
}

export interface AccountLedger {
  id: string;
  groupId: string;
  groupName: string;
  nature: AccountNature;
  code: string;
  name: string;
  systemKey: string | null;
  cashOrBank: boolean;
  openingBalanceMinor: number;
  isActive: boolean;
  version: number;
}

export interface AccountChart {
  groups: (AccountGroup & { ledgers: AccountLedger[] })[];
}

export interface AccountVoucherLine {
  id: string;
  ledgerId: string;
  ledgerCode: string;
  ledgerName: string;
  debitMinor: number;
  creditMinor: number;
  note: string | null;
}

export interface VoucherRef {
  id: string;
  voucherNumber: string;
}

export interface AccountVoucher {
  id: string;
  voucherNumber: string;
  type: VoucherType;
  voucherDate: string;
  narration: string;
  totalMinor: number;
  status: "POSTED" | "REVERSED";
  source: "MANUAL" | "DAY_END" | "REVERSAL";
  dayEndDate: string | null;
  reversalOf: VoucherRef | null;
  reversedBy: VoucherRef | null;
  reversedAt: string | null;
  reverseReason: string | null;
  createdAt: string;
  createdByName: string | null;
  lines: AccountVoucherLine[];
  version: number;
}

export interface LedgerStatement {
  ledger: AccountLedger;
  from: string;
  to: string;
  openingMinor: number;
  debitMinor: number;
  creditMinor: number;
  closingMinor: number;
  entries: {
    voucherId: string;
    voucherNumber: string;
    voucherDate: string;
    type: VoucherType;
    narration: string;
    debitMinor: number;
    creditMinor: number;
    balanceMinor: number;
  }[];
}

export interface TrialBalance {
  asOn: string;
  rows: { ledgerId: string; code: string; name: string; groupName: string; nature: AccountNature; debitMinor: number; creditMinor: number }[];
  debitMinor: number;
  creditMinor: number;
}

export interface DayBook {
  date: string;
  vouchers: AccountVoucher[];
  debitMinor: number;
  creditMinor: number;
}

export interface DayEndPreview {
  date: string;
  posted: boolean;
  voucher: AccountVoucher | null;
  collectedMinor: number;
  billedMinor: number;
  lines: { ledgerId: string; ledgerName: string; debitMinor: number; creditMinor: number }[];
}

export interface VouchersQuery {
  page: number;
  pageSize: number;
  search?: string;
  sort?: string;
  type?: VoucherType;
  from?: string;
  to?: string;
}
