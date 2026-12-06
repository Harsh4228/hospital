import { z } from "zod";
import type { Gender } from "../types";

// Form schemas for emergency. Inputs arrive as strings from the form; each schema turns them into
// the body the API expects (numbers, nulls for empty fields).

const text = (max: number) => z.string().trim().max(max, `Keep it under ${max} characters`);
const required = (max: number, message: string) => text(max).min(1, message);
const orNull = (max: number) => text(max).transform((v) => v || null);
const GENDERS = ["MALE", "FEMALE", "OTHER", "UNKNOWN"] as const;
const level = z.string().regex(/^[1-5]$/, "Choose the triage level").transform(Number);
const age = z
  .string()
  .trim()
  .regex(/^\d{1,3}$/, "Enter the age in years, a guess is fine")
  .transform(Number)
  .refine((n) => n <= 130, "Enter 0 to 130");

// Same rule as the API (backend/src/common/phone.ts): a mobile, or a landline with its STD code.
const isPhone = (v: string) => {
  let d = v.replace(/[\s\-().]/g, "");
  if (d.startsWith("+91")) d = d.slice(3);
  else if (d.startsWith("0091")) d = d.slice(4);
  return /^[6-9]\d{9}$/.test(d) || /^0[1-9]\d{9}$/.test(d);
};

// ---- Quick registration ----------------------------------------------------
// A registered patient (picked by search), or whatever is known about a new one. For an
// unconscious patient only a guessed age is needed; the desk completes the rest later.

export const newCaseSchema = z
  .object({
    patientId: z.string(),
    firstName: text(60),
    lastName: text(60),
    gender: z.enum(GENDERS),
    ageYears: z.string().trim(),
    phone: text(20).refine((v) => v === "" || isPhone(v), "Enter a 10-digit mobile number, or a landline with its STD code"),
    chiefComplaint: required(300, "Say why they came, in a few words"),
    triageLevel: level,
    triageNotes: orNull(1000),
  })
  .superRefine((v, ctx) => {
    if (v.patientId) return;
    if (!/^\d{1,3}$/.test(v.ageYears) || Number(v.ageYears) > 130) {
      ctx.addIssue({ code: "custom", path: ["ageYears"], message: "Enter the age in years, a guess is fine" });
    }
  });

export type NewCaseFormInput = z.input<typeof newCaseSchema>;
export type NewCaseValues = z.output<typeof newCaseSchema>;

export interface NewCaseBody {
  patientId: string | null;
  newPatient: { firstName: string | null; lastName: string | null; gender: Gender; ageYears: number; phone: string | null } | null;
  chiefComplaint: string;
  triageLevel: number;
  triageNotes: string | null;
}

export function newCaseToBody(v: NewCaseValues): NewCaseBody {
  return {
    patientId: v.patientId || null,
    newPatient: v.patientId
      ? null
      : { firstName: v.firstName || null, lastName: v.lastName || null, gender: v.gender, ageYears: Number(v.ageYears), phone: v.phone || null },
    chiefComplaint: v.chiefComplaint,
    triageLevel: v.triageLevel,
    triageNotes: v.triageNotes,
  };
}

// ---- Triage, notes, details ------------------------------------------------

export const triageSchema = z.object({ triageLevel: level, triageNotes: orNull(1000) });
export type TriageFormInput = z.input<typeof triageSchema>;
export type TriageBody = z.output<typeof triageSchema> & { version: number };

export const noteSchema = z.object({ note: required(4000, "Write the note") });
export type NoteBody = z.output<typeof noteSchema>;

export const noteErrorSchema = z.object({ reason: text(300).min(3, "Say why the note is wrong, at least 3 characters") });
export type NoteErrorValues = z.output<typeof noteErrorSchema>;
export type NoteErrorBody = z.output<typeof noteErrorSchema> & { version: number };

// Once the patient is identified the real date of birth is often known; the API takes it or an
// age (never both), and both may be left out to keep what the record already has. Sending an age
// every time would overwrite a real date of birth with an estimate.
export const completeDetailsSchema = z
  .object({
    firstName: required(60, "Enter the first name"),
    lastName: orNull(60),
    gender: z.enum(GENDERS),
    dateOfBirth: z
      .string()
      .trim()
      .refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v), "Enter the date of birth")
      .transform((v) => v || undefined),
    ageYears: z
      .string()
      .trim()
      .refine((v) => v === "" || age.safeParse(v).success, "Enter 0 to 130 years, a guess is fine")
      .transform((v) => (v ? Number(v) : undefined)),
    phone: text(20).refine((v) => v === "" || isPhone(v), "Enter a 10-digit mobile number, or a landline with its STD code").transform((v) => v || null),
  })
  .superRefine((v, ctx) => {
    if (v.dateOfBirth !== undefined && v.ageYears !== undefined) {
      ctx.addIssue({ code: "custom", path: ["ageYears"], message: "Give the date of birth or the age, not both" });
    }
  });
export type CompleteDetailsFormInput = z.input<typeof completeDetailsSchema>;
export type CompleteDetailsValues = z.output<typeof completeDetailsSchema>;
export type CompleteDetailsBody = CompleteDetailsValues & { version: number };

// ---- Leaving the department ------------------------------------------------

export const statusSchema = z
  .object({
    status: z.enum(["IN_TREATMENT", "DISCHARGED", "TRANSFERRED"]),
    disposition: orNull(300),
    dispositionNotes: orNull(1000),
  })
  .superRefine((v, ctx) => {
    if (v.status !== "IN_TREATMENT" && !v.disposition) {
      ctx.addIssue({ code: "custom", path: ["disposition"], message: v.status === "DISCHARGED" ? "Say how they left, like Sent home with advice" : "Say where they were sent" });
    }
  });
export type StatusFormInput = z.input<typeof statusSchema>;
export type StatusValues = z.output<typeof statusSchema>;
// doctorId: when starting treatment, the treating doctor's login.
export type StatusBody = z.output<typeof statusSchema> & { version: number; doctorId?: string | null };

export const admitSchema = z.object({
  admittingDoctorId: z.string().min(1, "Choose the admitting doctor"),
  bedId: z.string().min(1, "Choose a free bed"),
  departmentId: z.string().transform((v) => v || null),
  reason: required(500, "Give the reason for admission"),
});
export type AdmitFormInput = z.input<typeof admitSchema>;
export type AdmitValues = z.output<typeof admitSchema>;
export type AdmitBody = z.output<typeof admitSchema> & { version: number };
