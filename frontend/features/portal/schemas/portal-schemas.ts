import { z } from "zod";

// What the patient types to open their link.
export const verifySchema = z.object({
  dateOfBirth: z.string().min(1, "Enter your date of birth"),
  phoneLast4: z.string().trim().regex(/^\d{4}$/, "Enter the last 4 digits of your phone number"),
});

export type VerifyInput = z.input<typeof verifySchema>;
export type VerifyBody = z.output<typeof verifySchema> & { token: string };

// ---- Portal extras ----

export const bookingSchema = z.object({
  departmentId: z.string(),
  date: z.string().min(1, "Choose a day"),
  doctorId: z.string().min(1, "Choose a doctor"),
  time: z.string().min(1, "Choose a time"),
  reason: z.string().trim().max(300, "Keep it under 300 characters"),
});
export type BookingInput = z.input<typeof bookingSchema>;
export const bookingToBody = (v: z.output<typeof bookingSchema>, patientId?: string) => ({
  patientId,
  doctorId: v.doctorId,
  date: v.date,
  time: v.time,
  reason: v.reason || null,
});

export const cancelSchema = z.object({ reason: z.string().trim().min(3, "Tell us why, in a few words").max(300) });
export type CancelInput = z.input<typeof cancelSchema>;

export const feedbackSchema = z.object({
  kind: z.enum(["FEEDBACK", "COMPLAINT"]),
  category: z.enum(["DOCTOR", "NURSING", "FRONT_DESK", "BILLING", "CLEANLINESS", "FOOD", "WAITING_TIME", "OTHER"], { error: "Choose what it is about" }),
  rating: z.coerce.number<string>().int().min(1, "Choose 1 to 5 stars").max(5, "Choose 1 to 5 stars"),
  comment: z.string().trim().max(2000, "Keep it under 2000 characters"),
});
export type FeedbackFormInput = z.input<typeof feedbackSchema>;
export type FeedbackFormValues = z.output<typeof feedbackSchema>;
export const feedbackToBody = (v: FeedbackFormValues, patientId?: string) => ({ patientId, appointmentId: null, kind: v.kind, category: v.category, rating: v.rating, comment: v.comment || null });

export const familySchema = z.object({
  mrn: z.string().trim().min(3, "Enter their hospital number (MRN)").max(40),
  dateOfBirth: z.string().min(1, "Enter their date of birth"),
  relation: z.string().trim().min(2, "Say how you are related").max(60),
});
export type FamilyInput = z.input<typeof familySchema>;
