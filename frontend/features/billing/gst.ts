// Tax breakdown for a printed bill, as Indian GST needs it. Every figure is integer paise and
// comes from the bill lines as they were billed (rate and tax stored on each line).
import type { BillItem } from "./types";

export const taxableValueOf = (item: Pick<BillItem, "quantity" | "unitPriceMinor" | "discountMinor">) =>
  item.quantity * item.unitPriceMinor - item.discountMinor;

export interface TaxRateRow {
  rateBasisPoints: number;
  taxableMinor: number;
  cgstMinor: number;
  sgstMinor: number;
  taxMinor: number;
}

// Intra-state supply: the tax at each rate is split equally into CGST and SGST. An odd paisa
// goes to CGST, so the two halves always add up to the tax on the bill.
export function splitTax(taxMinor: number) {
  const cgstMinor = Math.ceil(taxMinor / 2);
  return { cgstMinor, sgstMinor: taxMinor - cgstMinor };
}

export function taxSummary(items: BillItem[]) {
  const byRate = new Map<number, { taxableMinor: number; taxMinor: number }>();
  for (const item of items) {
    const row = byRate.get(item.taxRateBasisPoints) ?? { taxableMinor: 0, taxMinor: 0 };
    row.taxableMinor += taxableValueOf(item);
    row.taxMinor += item.taxMinor;
    byRate.set(item.taxRateBasisPoints, row);
  }
  const rows: TaxRateRow[] = [...byRate.entries()]
    .sort(([a], [b]) => a - b)
    .map(([rateBasisPoints, r]) => ({ rateBasisPoints, ...r, ...splitTax(r.taxMinor) }));
  const sum = (key: keyof Omit<TaxRateRow, "rateBasisPoints">) => rows.reduce((s, r) => s + r[key], 0);
  return { rows, taxableMinor: sum("taxableMinor"), cgstMinor: sum("cgstMinor"), sgstMinor: sum("sgstMinor"), taxMinor: sum("taxMinor") };
}

// ---- Amount in words, Indian numbering (lakh, crore) ----

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function belowHundred(n: number) {
  return n < 20 ? ONES[n]! : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ""}`;
}

function belowThousand(n: number) {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  return [hundreds ? `${ONES[hundreds]} Hundred` : "", rest ? belowHundred(rest) : ""].filter(Boolean).join(" ");
}

function wholeInWords(n: number): string {
  if (n === 0) return "Zero";
  const parts: string[] = [];
  const crore = Math.floor(n / 10_000_000);
  const lakh = Math.floor((n % 10_000_000) / 100_000);
  const thousand = Math.floor((n % 100_000) / 1000);
  const rest = n % 1000;
  if (crore) parts.push(`${wholeInWords(crore)} Crore`);
  if (lakh) parts.push(`${belowHundred(lakh)} Lakh`);
  if (thousand) parts.push(`${belowHundred(thousand)} Thousand`);
  if (rest) parts.push(belowThousand(rest));
  return parts.join(" ");
}

// 73600 -> "Rupees Seven Hundred Thirty Six only"; 10050 -> "Rupees One Hundred and Fifty Paise only".
export function amountInWords(minor: number) {
  const abs = Math.abs(minor);
  const rupees = Math.floor(abs / 100);
  const paise = abs % 100;
  return `Rupees ${wholeInWords(rupees)}${paise ? ` and ${belowHundred(paise)} Paise` : ""} only`;
}
