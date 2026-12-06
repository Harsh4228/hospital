import { z } from 'zod';
import { version } from '../../common/optimistic-lock.ts';
import { booleanQuery, paginationQuery, sortQuery } from '../../common/pagination.ts';
import { optionalPhoneSchema } from '../../common/phone.ts';

export const MLC_TYPES = ['ROAD_ACCIDENT', 'ASSAULT', 'BURNS', 'POISONING', 'FALL', 'OTHER'] as const;
export const INTIMATION_MODES = ['PHONE', 'IN_PERSON', 'WRITTEN'] as const;

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);

const day = z.iso.date('Enter a date as YYYY-MM-DD');

export const caseParams = z.object({ id: z.uuid() });
export const intimationParams = z.object({ id: z.uuid(), intimationId: z.uuid() });

export const markMlcBody = z.object({
  type: z.enum(MLC_TYPES),
  reason: z.string().trim().min(3, 'Say why this is a medico-legal case').max(300),
  injuryDescription: text(2000),
  broughtByName: text(120),
  broughtByRelation: text(40),
  broughtByPhone: optionalPhoneSchema,
});

export const updateMlcBody = markMlcBody.omit({ type: true, reason: true }).extend({ version });

export const mlcErrorBody = z.object({ version, reason: z.string().trim().min(3, 'Give the reason').max(300) });

export const intimationBody = z.object({
  policeStation: z.string().trim().min(2, 'Enter the police station').max(120),
  officerName: text(120),
  officerBadge: text(40),
  intimatedAt: z.coerce.date(),
  mode: z.enum(INTIMATION_MODES),
  referenceNumber: text(60),
});

// The FIR or diary number often comes later; it is the only thing changed afterwards.
export const intimationReferenceBody = z.object({ version, referenceNumber: z.string().trim().min(1, 'Enter the number').max(60) });

export const mlcRegisterQuery = paginationQuery.extend({
  type: z.enum(MLC_TYPES).optional(),
  from: day.optional(),
  to: day.optional(),
  includeErrors: booleanQuery,
  sort: sortQuery(['markedAt', 'mlcNumber']),
});

export type MarkMlcInput = z.infer<typeof markMlcBody>;
export type UpdateMlcInput = z.infer<typeof updateMlcBody>;
export type IntimationInput = z.infer<typeof intimationBody>;
export type MlcRegisterQuery = z.infer<typeof mlcRegisterQuery>;
