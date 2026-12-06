import { z } from "zod";

export const MAX_RANGE_DAYS = 366;
const day = z.iso.date("Enter a date");
const daysBetween = (from: string, to: string) => (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;

// The same rules as the API's range query: both ends set, in order, at most 366 days apart.
export const rangeSchema = z
  .object({ from: day, to: day })
  .refine((r) => r.to >= r.from, { path: ["to"], message: "The end date must be on or after the start date." })
  .refine((r) => daysBetween(r.from, r.to) <= MAX_RANGE_DAYS, { path: ["to"], message: `Choose a range of at most ${MAX_RANGE_DAYS} days.` });

// The first problem with a range, or null when it can be sent.
export function rangeError(range: { from: string; to: string }) {
  const parsed = rangeSchema.safeParse(range);
  return parsed.success ? null : (parsed.error.issues[0]?.message ?? "Check the dates.");
}
