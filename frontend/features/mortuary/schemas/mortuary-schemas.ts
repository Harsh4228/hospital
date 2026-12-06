import { z } from "zod";
import type { AdmitBody, CertificateBody, ReleaseBody, UpdateCaseBody } from "../api/mortuary-api";
import { CASE_SOURCES, MANNERS_OF_DEATH, RECEIVER_ID_TYPES } from "../types";

// Same rule as the API (backend/src/common/phone.ts): a mobile, or a landline with its STD code.
const isPhone = (v: string) => {
  let d = v.replace(/[\s\-().]/g, "");
  if (d.startsWith("+91")) d = d.slice(3);
  else if (d.startsWith("0091")) d = d.slice(4);
  return /^[6-9]\d{9}$/.test(d) || /^0[1-9]\d{9}$/.test(d);
};

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null);

// <input type="datetime-local"> value, sent as ISO (UTC).
const localDateTime = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/, "Enter the date and time")
  .refine((v) => new Date(v).getTime() <= Date.now() + 60_000, "Cannot be in the future");
const toIso = (v: string) => new Date(v).toISOString();

const stationRule = { path: ["policeStation"], message: "Enter the police station for a medico-legal case" };

// ---- Admit -------------------------------------------------------------------------------------

export const admitSchema = z
  .object({
    unknownDescription: optional(500),
    timeOfDeath: localDateTime,
    causeOfDeath: optional(1000),
    source: z.enum(CASE_SOURCES),
    isMlc: z.boolean(),
    policeStation: optional(120),
    firNumber: optional(60),
    emergencyCaseId: z
      .string()
      .trim()
      .refine((v) => v === "" || /^[0-9a-f-]{36}$/i.test(v), "Paste the emergency case id")
      .transform((v) => v || null),
    chamberId: z.string().transform((v) => v || null),
    postMortemRequested: z.boolean(),
  })
  .refine((v) => !v.isMlc || !!v.policeStation, stationRule);

export type AdmitFormInput = z.input<typeof admitSchema>;
export type AdmitFormValues = z.output<typeof admitSchema>;
export const admitToBody = (v: AdmitFormValues, patientId: string | null): AdmitBody => ({
  ...v,
  patientId,
  unknownDescription: patientId ? null : v.unknownDescription,
  emergencyCaseId: patientId ? v.emergencyCaseId : null,
  timeOfDeath: toIso(v.timeOfDeath),
});

// ---- Update ------------------------------------------------------------------------------------

export const updateCaseSchema = z
  .object({
    causeOfDeath: optional(1000),
    isMlc: z.boolean(),
    policeStation: optional(120),
    firNumber: optional(60),
    postMortemRequested: z.boolean(),
    postMortemDone: z.boolean(),
  })
  .refine((v) => !v.isMlc || !!v.policeStation, stationRule)
  .refine((v) => !v.postMortemDone || v.postMortemRequested, { path: ["postMortemDone"], message: "Mark the post-mortem as requested first" });

export type UpdateCaseFormInput = z.input<typeof updateCaseSchema>;
export type UpdateCaseFormValues = z.output<typeof updateCaseSchema> & UpdateCaseBody;

// ---- Certificate -------------------------------------------------------------------------------

export const certificateSchema = z.object({
  immediateCause: z.string().trim().min(2, "Enter the immediate cause").max(300),
  immediateInterval: optional(60),
  antecedentCause: optional(300),
  antecedentInterval: optional(60),
  underlyingCause: optional(300),
  underlyingInterval: optional(60),
  otherConditions: optional(500),
  mannerOfDeath: z.enum(MANNERS_OF_DEATH, { error: "Choose the manner of death" }),
  certifyingDoctorName: z.string().trim().min(2, "Enter the certifying doctor").max(120),
  certifyingDoctorRegNo: optional(40),
});

export type CertificateFormInput = z.input<typeof certificateSchema>;
export type CertificateFormValues = z.output<typeof certificateSchema> & CertificateBody;

// ---- Release -----------------------------------------------------------------------------------

export const releaseSchema = (isMlc: boolean) =>
  z
    .object({
      receiverName: z.string().trim().min(2, "Enter who receives the body").max(120),
      receiverRelation: z.string().trim().min(2, "Enter the relation").max(60),
      receiverIdType: z.enum(RECEIVER_ID_TYPES, { error: "Choose the ID proof" }),
      receiverIdNumber: z
        .string()
        .trim()
        .transform((v) => v.toUpperCase().replace(/[\s-]/g, ""))
        .pipe(z.string().regex(/^[A-Z0-9/]{4,30}$/, "Use 4 to 30 letters or numbers")),
      receiverPhone: z
        .string()
        .trim()
        .refine(isPhone, "Enter a 10-digit mobile number, or a landline with its STD code")
        .transform((v) => v.replace(/[\s-]/g, "")),
      witnessName: z.string().trim().min(2, "Enter the witness").max(120),
      releasedAt: localDateTime,
      policeNocReference: optional(80),
      note: optional(500),
    })
    .refine((v) => !isMlc || !!v.policeNocReference, { path: ["policeNocReference"], message: "A medico-legal body needs the police NOC reference" });

export type ReleaseFormInput = z.input<ReturnType<typeof releaseSchema>>;
export type ReleaseFormValues = z.output<ReturnType<typeof releaseSchema>>;
export const releaseToBody = (v: ReleaseFormValues): ReleaseBody => ({ ...v, releasedAt: toIso(v.releasedAt) });
