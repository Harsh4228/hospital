import { apiRequest, apiUrl, ensureSession, type Page } from "@/shared/lib/api-client";
import type { AccountChart, AccountGroup, AccountLedger, AccountNature, AccountVoucher, DayBook, DayEndPreview, LedgerStatement, TrialBalance, VoucherType, VouchersQuery } from "../types";

const unwrap = <T,>(res: { data: T }) => res.data;

export interface LedgerBody {
  groupId: string;
  code: string;
  name: string;
  cashOrBank: boolean;
  openingBalanceMinor: number;
}

export interface VoucherBody {
  type: VoucherType;
  voucherDate: string;
  narration: string;
  lines: { ledgerId: string; debitMinor: number; creditMinor: number; note: string | null }[];
}

export const accountsApi = {
  chart: () => apiRequest<{ data: AccountChart }>("/accounts/chart").then(unwrap),
  createGroup: (body: { code: string; name: string; nature: AccountNature }, idempotencyKey?: string) =>
    apiRequest<{ data: AccountGroup }>("/accounts/groups", { method: "POST", body, idempotencyKey }).then(unwrap),
  createLedger: (body: LedgerBody, idempotencyKey?: string) => apiRequest<{ data: AccountLedger }>("/accounts/ledgers", { method: "POST", body, idempotencyKey }).then(unwrap),
  statement: (id: string, range: { from: string; to: string }) =>
    apiRequest<{ data: LedgerStatement }>(`/accounts/ledgers/${id}/statement`, { query: { ...range } }).then(unwrap),

  listVouchers: (query: VouchersQuery) => apiRequest<Page<AccountVoucher>>("/accounts/vouchers", { query: { ...query } }),
  createVoucher: (body: VoucherBody, idempotencyKey?: string) =>
    apiRequest<{ data: AccountVoucher }>("/accounts/vouchers", { method: "POST", body, idempotencyKey }).then(unwrap),
  reverseVoucher: (id: string, version: number, reason: string) =>
    apiRequest<{ data: AccountVoucher }>(`/accounts/vouchers/${id}/reverse`, { method: "POST", body: { version, reason } }).then(unwrap),

  dayEnd: (date: string) => apiRequest<{ data: DayEndPreview }>("/accounts/day-end", { query: { date } }).then(unwrap),
  postDayEnd: (date: string, idempotencyKey?: string) =>
    apiRequest<{ data: AccountVoucher }>("/accounts/day-end", { method: "POST", body: { date }, idempotencyKey }).then(unwrap),

  trialBalance: (asOn: string) => apiRequest<{ data: TrialBalance }>("/accounts/trial-balance", { query: { asOn } }).then(unwrap),
  dayBook: (date: string) => apiRequest<{ data: DayBook }>("/accounts/day-book", { query: { date } }).then(unwrap),

  // The browser downloads the XML itself, so make sure the session is fresh first.
  async downloadTally(range: { from: string; to: string }) {
    await ensureSession().catch(() => undefined);
    window.location.assign(apiUrl(`/accounts/tally-export?${new URLSearchParams(range).toString()}`));
  },
};
