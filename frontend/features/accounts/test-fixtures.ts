// Test data for the accounts feature's tests, shaped like the API's responses.
import type { AccountLedger, AccountVoucher } from "./types";

export function ledger(overrides: Partial<AccountLedger> = {}): AccountLedger {
  return {
    id: "ledger-cash",
    groupId: "group-1",
    groupName: "Current assets",
    nature: "ASSET",
    code: "CASH",
    name: "Cash",
    systemKey: "CASH",
    cashOrBank: true,
    openingBalanceMinor: 0,
    isActive: true,
    version: 1,
    ...overrides,
  };
}

export function voucher(overrides: Partial<AccountVoucher> = {}): AccountVoucher {
  return {
    id: "voucher-1",
    voucherNumber: "JV-2026-000001",
    type: "PAYMENT",
    voucherDate: "2026-12-05",
    narration: "December rent",
    totalMinor: 150000,
    status: "POSTED",
    source: "MANUAL",
    dayEndDate: null,
    reversalOf: null,
    reversedBy: null,
    reversedAt: null,
    reverseReason: null,
    createdAt: "2026-12-05T06:00:00Z",
    createdByName: "Asha Accountant",
    lines: [
      { id: "l1", ledgerId: "ledger-rent", ledgerCode: "RENT", ledgerName: "Rent", debitMinor: 150000, creditMinor: 0, note: null },
      { id: "l2", ledgerId: "ledger-cash", ledgerCode: "CASH", ledgerName: "Cash", debitMinor: 0, creditMinor: 150000, note: null },
    ],
    version: 1,
    ...overrides,
  };
}
