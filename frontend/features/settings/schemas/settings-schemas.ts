import { z } from "zod";
import { parseMoneyToMinor } from "@/shared/lib/format";
import { DEPARTMENT_KINDS, ID_RESET_RULES, SERVICE_CATEGORIES } from "../types";

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null);

const optionalUrl = z
  .string()
  .trim()
  .refine((value) => value === "" || z.url().safeParse(value).success, "Enter a full web address, starting with https://")
  .transform((value) => value || null);

const code = z
  .string()
  .trim()
  .min(1, "Enter a short code")
  .max(20, "Use at most 20 characters")
  .regex(/^[A-Za-z0-9_-]+$/, "Use letters, numbers, - or _ only")
  .transform((value) => value.toUpperCase());

export const hospitalSchema = z.object({
  name: z.string().trim().min(1, "Enter the hospital name").max(120),
  legalName: optional(160),
  addressLine1: z.string().trim().min(1, "Enter the address").max(160),
  addressLine2: optional(160),
  city: z.string().trim().min(1, "Enter the city").max(80),
  state: z.string().trim().min(1, "Enter the state").max(80),
  postalCode: z.string().trim().min(1, "Enter the postal code").max(12),
  country: z
    .string()
    .trim()
    .length(2, "Use the 2-letter country code, for example IN")
    .transform((value) => value.toUpperCase()),
  phone: z.string().trim().min(6, "Enter a phone number").max(20),
  email: z
    .string()
    .trim()
    .refine((value) => value === "" || z.email().safeParse(value).success, "Enter a valid email address")
    .transform((value) => value || null),
  website: optionalUrl,
  taxNumber: optional(30),
  registrationNumber: optional(60),
  hfrId: z
    .string()
    .trim()
    .refine((v) => !v || /^IN[0-9A-Z]{8,12}$/i.test(v), "An HFR ID starts with IN, like IN2910000123")
    .transform((v) => (v ? v.toUpperCase() : null)),
  timezone: z.string().min(1, "Choose a time zone"),
  currency: z
    .string()
    .trim()
    .length(3, "Use the 3-letter currency code, for example INR")
    .transform((value) => value.toUpperCase()),
  sessionIdleMinutes: z.coerce.number<string>().int().min(5, "At least 5 minutes").max(120, "At most 120 minutes"),
});

export const departmentSchema = z.object({
  code,
  name: z.string().trim().min(1, "Enter the department name").max(120),
  kind: z.enum(DEPARTMENT_KINDS, "Choose a type"),
});

export const taxSchema = z.object({
  name: z.string().trim().min(1, "Enter a name, for example GST 18%").max(60),
  // Entered as a percentage ("18" or "2.5"), sent as basis points.
  rate: z
    .string()
    .trim()
    .regex(/^\d{1,3}(\.\d{1,2})?$/, "Enter a percentage, for example 18 or 2.5")
    .transform((value) => Math.round(Number(value) * 100))
    .refine((bp) => bp <= 10000, "Use 100% or less"),
});

export const serviceSchema = z.object({
  code,
  name: z.string().trim().min(1, "Enter the service name").max(120),
  category: z.enum(SERVICE_CATEGORIES, "Choose a category"),
  departmentId: z.string().transform((value) => value || null),
  taxId: z.string().transform((value) => value || null),
  // Printed on GST bills; empty means none.
  hsnSac: z
    .string()
    .trim()
    .regex(/^(\d{4,8})?$/, "Enter 4 to 8 digits, for example 999312")
    .transform((value) => value || null),
  // Entered in rupees ("300" or "300.50"), sent in paise.
  price: z
    .string()
    .transform((value, ctx) => {
      const minor = parseMoneyToMinor(value);
      if (minor === null) {
        ctx.addIssue({ code: "custom", message: "Enter an amount, for example 300 or 300.50" });
        return z.NEVER;
      }
      return minor;
    }),
});

export const idFormatSchema = z.object({
  prefix: z
    .string()
    .trim()
    .min(1, "Enter a prefix")
    .max(10, "Use at most 10 characters")
    .regex(/^[A-Za-z0-9]+$/, "Use letters and numbers only")
    .transform((value) => value.toUpperCase()),
  includeYear: z.boolean(),
  resetRule: z.enum(ID_RESET_RULES),
  padding: z.coerce.number<string>().int().min(3, "At least 3 digits").max(10, "At most 10 digits"),
  nextValue: z.coerce.number<string>().int().min(1, "At least 1"),
});

export type HospitalFormInput = z.input<typeof hospitalSchema>;
export type HospitalValues = z.output<typeof hospitalSchema>;
export type DepartmentFormInput = z.input<typeof departmentSchema>;
export type DepartmentValues = z.output<typeof departmentSchema>;
export type TaxFormInput = z.input<typeof taxSchema>;
export type TaxValues = z.output<typeof taxSchema>;
export type ServiceFormInput = z.input<typeof serviceSchema>;
export type ServiceValues = z.output<typeof serviceSchema>;
export type IdFormatFormInput = z.input<typeof idFormatSchema>;
export type IdFormatValues = z.output<typeof idFormatSchema>;
