import { z } from 'zod';

// Indian phone numbers (the hospital's country). Accepts "98765 43210", "+91-98765-43210",
// or a number with the trunk 0 ("080 2345 6789", "098765 43210"), and stores digits only.
// A leading 0 is kept: "08023456789" could be a Bengaluru landline or a mobile written with 0,
// and only the landline needs the 0 to be dialled. Compare numbers by their last 10 digits.
export function normalizeIndianPhone(input: string): string | null {
  let digits = input.replace(/[\s\-().]/g, '');
  if (digits.startsWith('+91')) digits = digits.slice(3);
  else if (digits.startsWith('0091')) digits = digits.slice(4);
  if (!/^\d+$/.test(digits)) return null;
  // Mobile: 10 digits starting 6-9.
  if (/^[6-9]\d{9}$/.test(digits)) return digits;
  // With the trunk 0: a landline (0 + STD code + number) or a mobile, 11 digits in all.
  if (/^0[1-9]\d{9}$/.test(digits)) return digits;
  return null;
}

export const phoneSchema = z.string().transform((value, ctx) => {
  const phone = normalizeIndianPhone(value);
  if (!phone) {
    ctx.addIssue({ code: 'custom', message: 'Enter a 10-digit mobile number, or a landline with its STD code' });
    return z.NEVER;
  }
  return phone;
});

// Optional phone: empty means none.
export const optionalPhoneSchema = z
  .string()
  .nullish()
  .transform((value, ctx) => {
    if (!value || !value.trim()) return null;
    const phone = normalizeIndianPhone(value);
    if (!phone) {
      ctx.addIssue({ code: 'custom', message: 'Enter a 10-digit mobile number, or a landline with its STD code' });
      return z.NEVER;
    }
    return phone;
  });
