import { z } from "zod";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null);

export const medicineRowSchema = z.object({
  medicine: z.string().trim().min(1, "Enter the medicine name").max(120),
  dose: z.string().trim().min(1, "Enter the dose (e.g. 500 mg)").max(60),
  frequency: z.string().trim().min(1, "Enter how often (e.g. 1-0-1)").max(60),
  duration: z.string().trim().min(1, "Enter for how long (e.g. 5 days)").max(60),
  instructions: optionalText(200),
});

export const orderRowSchema = z.object({
  serviceId: z.string().min(1, "Choose a test or investigation"),
  code: z.string(),
  name: z.string(),
  category: z.string(),
  note: optionalText(200),
});

export const consultationSchema = z
  .object({
    complaints: optionalText(4000),
    examination: optionalText(4000),
    diagnosis: optionalText(1000),
    advice: optionalText(2000),
    followUpDate: z
      .string()
      .trim()
      .transform((val) => val || null),
    admissionAdvised: z.boolean(),
    admissionReason: optionalText(500),
    medicines: z.array(medicineRowSchema).max(50),
    orders: z.array(orderRowSchema).max(50),
  })
  .superRefine((data, ctx) => {
    if (data.admissionAdvised && !data.admissionReason) {
      ctx.addIssue({
        code: "custom",
        path: ["admissionReason"],
        message: "Give the reason for advising admission",
      });
    }
  });

export type ConsultationFormInput = z.input<typeof consultationSchema>;
export type ConsultationFormValues = z.output<typeof consultationSchema>;
export type MedicineRowInput = z.input<typeof medicineRowSchema>;
export type OrderRowInput = z.input<typeof orderRowSchema>;

export interface UpdateOpdVisitBody {
  complaints: string | null;
  examination: string | null;
  diagnosis: string | null;
  advice: string | null;
  followUpDate: string | null;
  admissionAdvised: boolean;
  admissionReason: string | null;
  medicines: {
    medicine: string;
    dose: string;
    frequency: string;
    duration: string;
    instructions: string | null;
  }[];
  orders: {
    serviceId: string;
    note: string | null;
  }[];
  version: number;
}

export function consultationFormToBody(values: ConsultationFormValues, version: number): UpdateOpdVisitBody {
  return {
    complaints: values.complaints,
    examination: values.examination,
    diagnosis: values.diagnosis,
    advice: values.advice,
    followUpDate: values.followUpDate,
    admissionAdvised: values.admissionAdvised,
    admissionReason: values.admissionReason,
    medicines: values.medicines.map((m) => ({
      medicine: m.medicine,
      dose: m.dose,
      frequency: m.frequency,
      duration: m.duration,
      instructions: m.instructions,
    })),
    orders: values.orders.map((o) => ({
      serviceId: o.serviceId,
      note: o.note,
    })),
    version,
  };
}

