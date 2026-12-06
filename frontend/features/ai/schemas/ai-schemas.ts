import { z } from "zod";

export const consultNoteSchema = z.object({
  text: z.string().trim().min(10, "Write at least a line of the note").max(8000, "Keep the note under 8000 characters"),
});
export type ConsultNoteFormValues = z.infer<typeof consultNoteSchema>;

const day = z.union([z.literal(""), z.iso.date("Enter a date")]);

export const usageRangeSchema = z
  .object({ from: day, to: day })
  .refine((v) => !v.from || !v.to || v.from <= v.to, { message: "The start date is after the end date", path: ["to"] });
export type UsageRangeValues = z.infer<typeof usageRangeSchema>;

export function usageRangeToQuery(v: UsageRangeValues) {
  return { from: v.from || undefined, to: v.to || undefined };
}
