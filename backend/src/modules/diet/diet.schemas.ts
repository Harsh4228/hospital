import { z } from 'zod';
import { version } from '../../common/optimistic-lock.ts';
import { booleanQuery, paginationQuery, sortQuery } from '../../common/pagination.ts';

export const DIET_TEXTURES = ['NORMAL', 'SOFT', 'MINCED', 'PUREED', 'LIQUID'] as const;
export const DIET_MEALS = ['BREAKFAST', 'LUNCH', 'SNACKS', 'DINNER'] as const;
export const DIET_ORDER_STATUSES = ['ACTIVE', 'SUPERSEDED', 'STOPPED'] as const;
export type DietMeal = (typeof DIET_MEALS)[number];

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

export const idParams = z.object({ id: z.uuid() });
export const admissionParams = z.object({ admissionId: z.uuid() });

// ---- Diet types --------------------------------------------------------------------------------

export const listDietTypesQuery = paginationQuery.extend({
  // Inactive types are hidden unless asked for (the masters screen shows them).
  includeInactive: booleanQuery,
  sort: sortQuery(['name', 'createdAt']),
});

const typeFields = {
  name: z.string().trim().min(2, 'Enter the diet name').max(80),
  description: optionalText(300),
  dailyChargeMinor: z.number().int().nonnegative().nullish().transform((v) => v ?? null),
  serviceId: z.uuid().nullish().transform((v) => v ?? null),
};

export const createDietTypeBody = z.object(typeFields);
export const updateDietTypeBody = z.object({ version, ...typeFields, isActive: z.boolean() });

// ---- Orders ------------------------------------------------------------------------------------

export const createDietOrderBody = z
  .object({
    dietTypeId: z.uuid({ error: 'Choose the diet' }),
    texture: z.enum(DIET_TEXTURES).default('NORMAL'),
    restrictions: optionalText(500),
    // Empty for nil by mouth.
    meals: z.array(z.enum(DIET_MEALS)).max(4).refine((m) => new Set(m).size === m.length, 'Each meal once'),
    startAt: z.iso.datetime({ offset: true }).nullish().transform((v) => (v ? new Date(v) : null)),
    endAt: z.iso.datetime({ offset: true }).nullish().transform((v) => (v ? new Date(v) : null)),
    notes: optionalText(500),
  })
  .refine((b) => !b.endAt || !b.startAt || b.endAt > b.startAt, { path: ['endAt'], message: 'The end must be after the start' });

export const stopDietOrderBody = z.object({ version, reason: z.string().trim().min(3, 'Give the reason').max(300) });

// ---- Kitchen -----------------------------------------------------------------------------------

export const kitchenQuery = z.object({ date: z.iso.date().optional() });

export const markServedBody = z.object({
  orderId: z.uuid(),
  meal: z.enum(DIET_MEALS),
  date: z.iso.date(),
});

export type ListDietTypesQuery = z.infer<typeof listDietTypesQuery>;
export type CreateDietTypeInput = z.infer<typeof createDietTypeBody>;
export type UpdateDietTypeInput = z.infer<typeof updateDietTypeBody>;
export type CreateDietOrderInput = z.infer<typeof createDietOrderBody>;
export type StopDietOrderInput = z.infer<typeof stopDietOrderBody>;
export type MarkServedInput = z.infer<typeof markServedBody>;
