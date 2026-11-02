import { z } from 'zod';

export const idParams = z.object({ id: z.uuid() });
export const listLinksQuery = z.object({ patientId: z.uuid() });
export const createLinkBody = z.object({ patientId: z.uuid() });

export const verifyBody = z.object({
  token: z.string().min(20).max(100),
  dateOfBirth: z.iso.date('Enter the date of birth'),
  phoneLast4: z.string().regex(/^\d{4}$/, 'Enter the last 4 digits of your phone number'),
});
