import { z } from "zod";
import { parseMoneyToMinor } from "@/shared/lib/format";
import type { LedgerBody, VoucherBody } from "../api/accounts-api";
import { NATURES, VOUCHER_TYPES } from "../types";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the date");

// "" means no amount on that side; otherwise rupees with up to 2 decimals.
const amount = z
  .string()
  .trim()
  .refine((v) => v === "" || parseMoneyToMinor(v) !== null, "Enter an amount, e.g. 1500.00")
  .transform((v) => (v === "" ? 0 : (parseMoneyToMinor(v) ?? 0)));

// ---- Voucher -----------------------------------------------------------------------------------

export const voucherLineSchema = z
  .object({
    ledgerId: z.string().min(1, "Choose a ledger"),
    debit: amount,
    credit: amount,
    note: z
      .string()
      .trim()
      .max(200)
      .transform((v) => v || null),
  })
  .superRefine((line, ctx) => {
    if (line.debit > 0 === line.credit > 0) ctx.addIssue({ code: "custom", path: ["debit"], message: "Enter a debit or a credit, not both" });
  });

export const voucherSchema = z
  .object({
    type: z.enum(VOUCHER_TYPES),
    voucherDate: day,
    narration: z.string().trim().min(3, "Enter the narration").max(500),
    lines: z.array(voucherLineSchema).min(2, "A voucher needs at least two lines").max(50),
  })
  .superRefine((v, ctx) => {
    const debit = v.lines.reduce((s, l) => s + l.debit, 0);
    const credit = v.lines.reduce((s, l) => s + l.credit, 0);
    if (debit !== credit) ctx.addIssue({ code: "custom", path: ["lines"], message: "Total debits must equal total credits" });
  });

export type VoucherFormInput = z.input<typeof voucherSchema>;
export type VoucherFormValues = z.output<typeof voucherSchema>;

export function voucherToBody(v: VoucherFormValues): VoucherBody {
  return {
    type: v.type,
    voucherDate: v.voucherDate,
    narration: v.narration,
    lines: v.lines.map((l) => ({ ledgerId: l.ledgerId, debitMinor: l.debit, creditMinor: l.credit, note: l.note })),
  };
}

// Totals of the lines as typed, for the running check under the form.
export function lineTotals(lines: { debit?: string; credit?: string }[] | undefined) {
  const sum = (key: "debit" | "credit") => (lines ?? []).reduce((s, l) => s + (parseMoneyToMinor(l[key] ?? "") ?? 0), 0);
  return { debitMinor: sum("debit"), creditMinor: sum("credit") };
}

// ---- Ledger ------------------------------------------------------------------------------------

export const ledgerSchema = z.object({
  groupId: z.string().min(1, "Choose a group"),
  code: z.string().trim().min(1, "Enter a code").max(20),
  name: z.string().trim().min(2, "Enter a name").max(100),
  cashOrBank: z.boolean(),
  opening: amount,
  openingSide: z.enum(["DEBIT", "CREDIT"]),
});

export type LedgerFormInput = z.input<typeof ledgerSchema>;
export type LedgerFormValues = z.output<typeof ledgerSchema>;

export function ledgerToBody(v: LedgerFormValues): LedgerBody {
  return { groupId: v.groupId, code: v.code.toUpperCase(), name: v.name, cashOrBank: v.cashOrBank, openingBalanceMinor: v.openingSide === "DEBIT" ? v.opening : -v.opening };
}

export const groupSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, "Enter a code")
    .max(20)
    .transform((v) => v.toUpperCase()),
  name: z.string().trim().min(2, "Enter a name").max(100),
  nature: z.enum(NATURES, { error: "Choose the nature" }),
});

export const reverseSchema = z.object({ reason: z.string().trim().min(3, "Give the reason").max(300) });
