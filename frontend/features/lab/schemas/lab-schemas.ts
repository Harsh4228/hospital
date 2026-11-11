import { z } from "zod";
import { LAB_SAMPLE_TYPES } from "../types";

export const createWalkInOrderSchema = z.object({
  patientId: z.string().uuid("Select a patient"),
  testIds: z.array(z.string().uuid()).min(1, "Select at least one test"),
});

export const cancelOrderSchema = z.object({
  reason: z.string().trim().min(1, "Reason is required").max(300),
});

export const collectSampleSchema = z.object({
  sampleType: z.enum(LAB_SAMPLE_TYPES),
});

export const enterResultItemSchema = z.object({
  orderItemId: z.string().uuid(),
  parameterId: z.string().uuid(),
  value: z.string().trim().min(1, "Value is required"),
  notes: z.string().trim().max(300).optional().nullable(),
});

export const enterResultsSchema = z.object({
  results: z.array(enterResultItemSchema).min(1, "Enter at least one result"),
});

export const correctResultSchema = z.object({
  resultId: z.string().uuid(),
  value: z.string().trim().min(1, "Value is required"),
  reason: z.string().trim().min(1, "Reason for correction is required").max(300),
});

export const labTestRangeSchema = z.object({
  gender: z.enum(["ANY", "MALE", "FEMALE"]).default("ANY"),
  minAgeMonths: z.coerce.number().int().min(0).default(0),
  maxAgeMonths: z.coerce.number().int().min(0).default(2400),
  normalLow: z.coerce.number().optional().nullable(),
  normalHigh: z.coerce.number().optional().nullable(),
  criticalLow: z.coerce.number().optional().nullable(),
  criticalHigh: z.coerce.number().optional().nullable(),
});

export const labTestParameterSchema = z.object({
  name: z.string().trim().min(1, "Parameter name is required").max(120),
  unit: z.string().trim().max(30).optional().nullable(),
  decimalPlaces: z.coerce.number().int().min(0).max(5).default(1),
  defaultNormalLow: z.coerce.number().optional().nullable(),
  defaultNormalHigh: z.coerce.number().optional().nullable(),
  defaultCriticalLow: z.coerce.number().optional().nullable(),
  defaultCriticalHigh: z.coerce.number().optional().nullable(),
  position: z.coerce.number().int().default(0),
  ranges: z.array(labTestRangeSchema).default([]),
});

export const labTestInputSchema = z.object({
  serviceId: z.string().uuid("Select a service"),
  sampleType: z.enum(LAB_SAMPLE_TYPES),
  turnaroundHours: z.coerce.number().int().min(1).optional().nullable(),
  isActive: z.boolean().default(true),
  parameters: z.array(labTestParameterSchema).default([]),
});

export type CreateWalkInOrderForm = z.infer<typeof createWalkInOrderSchema>;
export type CancelOrderForm = z.infer<typeof cancelOrderSchema>;
export type CollectSampleForm = z.infer<typeof collectSampleSchema>;
export type EnterResultsForm = z.infer<typeof enterResultsSchema>;
export type CorrectResultForm = z.infer<typeof correctResultSchema>;
export type LabTestForm = z.infer<typeof labTestInputSchema>;

