import { z } from 'zod';

const id = z.string().uuid();
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);
// For updates: left out keeps the saved value; null or "" clears it.
const keptText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((value) => (value === undefined ? undefined : value || null));
const required = (max: number, message: string) => z.string().trim().min(1, message).max(max);

export const idParams = z.object({ id });

export const listBedsQuery = z.object({
  wardId: id.optional(),
  bedType: z.enum(['GENERAL', 'SEMI_PRIVATE', 'PRIVATE', 'ICU']).optional(),
  status: z.enum(['FREE', 'OCCUPIED', 'RESERVED', 'CLEANING']).optional(),
  search: z.string().trim().max(100).optional(),
});

export const updateBedStatusBody = z.object({
  status: z.enum(['FREE', 'RESERVED', 'CLEANING']),
  notes: optionalText(500),
});

// A ward for one gender only (MALE or FEMALE); null or left out: anyone.
const wardGender = z.enum(['MALE', 'FEMALE']).nullish().transform((value) => value ?? null);

export const createWardBody = z.object({
  name: required(100, 'Enter the ward name'),
  code: required(20, 'Enter the ward code').toUpperCase(),
  floor: optionalText(50),
  description: optionalText(500),
  gender: wardGender,
});

export const updateWardBody = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  floor: keptText(50),
  description: keptText(500),
  gender: z.enum(['MALE', 'FEMALE']).nullable().optional(),
  isActive: z.boolean().optional(),
});

export const createRoomBody = z.object({
  wardId: id,
  name: required(100, 'Enter the room name'),
  code: required(20, 'Enter the room code').toUpperCase(),
  roomType: optionalText(50),
});

export const createBedBody = z.object({
  roomId: id,
  code: required(20, 'Enter the bed code').toUpperCase(),
  bedType: z.enum(['GENERAL', 'SEMI_PRIVATE', 'PRIVATE', 'ICU']),
  notes: optionalText(500),
});

export const updateBedBody = z.object({
  code: z.string().trim().min(1).max(20).toUpperCase().optional(),
  bedType: z.enum(['GENERAL', 'SEMI_PRIVATE', 'PRIVATE', 'ICU']).optional(),
  notes: keptText(500),
  isActive: z.boolean().optional(),
});

export const listTariffsQuery = z.object({
  bedType: z.enum(['GENERAL', 'SEMI_PRIVATE', 'PRIVATE', 'ICU']).optional(),
});

export const createBedTariffBody = z.object({
  bedType: z.enum(['GENERAL', 'SEMI_PRIVATE', 'PRIVATE', 'ICU']),
  dailyRateMinor: z.number().int().min(0, 'Daily rate cannot be negative'),
  taxPercent: z.number().int().min(0).max(28).default(0),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter date as YYYY-MM-DD'),
});

