import type { QualityIndicator } from "../types";

export function formatRate(rate: number | null, unit: string) {
  if (rate === null) return "—";
  const n = rate.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  return unit === "%" ? `${n}%` : `${n} ${unit}`;
}

// "At least 90%" / "At most 2 per 1000 patient days"
export function targetWords(i: Pick<QualityIndicator, "target" | "unit" | "direction">) {
  return `${i.direction === "HIGHER_BETTER" ? "At least" : "At most"} ${formatRate(i.target, i.unit)}`;
}
