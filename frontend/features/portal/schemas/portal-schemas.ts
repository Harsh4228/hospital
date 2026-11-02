import { z } from "zod";

// What the patient types to open their link.
export const verifySchema = z.object({
  dateOfBirth: z.string().min(1, "Enter your date of birth"),
  phoneLast4: z.string().trim().regex(/^\d{4}$/, "Enter the last 4 digits of your phone number"),
});

export type VerifyInput = z.input<typeof verifySchema>;
export type VerifyBody = z.output<typeof verifySchema> & { token: string };
