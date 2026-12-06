import { z } from 'zod';
import { version } from '../../common/optimistic-lock.ts';
import { paginationQuery } from '../../common/pagination.ts';

export const NURSING_SHIFTS = ['MORNING', 'EVENING', 'NIGHT'] as const;
export type NursingShift = (typeof NURSING_SHIFTS)[number];

export const IO_KINDS = ['INTAKE', 'OUTPUT'] as const;
export type IoKind = (typeof IO_KINDS)[number];
export const INTAKE_ROUTES = ['ORAL', 'IV', 'TUBE'] as const;
export const OUTPUT_ROUTES = ['URINE', 'DRAIN', 'VOMIT', 'STOOL'] as const;
export const IO_ROUTES = [...INTAKE_ROUTES, ...OUTPUT_ROUTES] as const;
export type IoRoute = (typeof IO_ROUTES)[number];

// The most one entry may hold; a bigger volume is charted as several entries.
export const MAX_ENTRY_ML = 5000;

const sbar = (label: string) => z.string().trim().min(3, `Write the ${label}`).max(2000);

export const admissionParams = z.object({ admissionId: z.uuid() });
export const idParams = z.object({ id: z.uuid() });
export const entryParams = z.object({ admissionId: z.uuid(), entryId: z.uuid() });

// The ward handover list. Omitted ward: the first ward.
export const wardHandoverQuery = z.object({ wardId: z.uuid().optional() });

export const listHandoversQuery = paginationQuery.pick({ page: true, pageSize: true });

export const createHandoverBody = z.object({
  // Omitted: the shift running now, in the hospital's time zone.
  shift: z.enum(NURSING_SHIFTS).optional(),
  // The local date the shift starts on (a night shift belongs to the evening it starts).
  shiftDate: z.iso.date().optional(),
  receivedById: z.uuid('Choose who takes over'),
  situation: sbar('situation'),
  background: sbar('background'),
  assessment: sbar('assessment'),
  recommendation: sbar('recommendation'),
});

export const updateHandoverBody = z.object({
  version,
  receivedById: z.uuid('Choose who takes over').optional(),
  situation: sbar('situation').optional(),
  background: sbar('background').optional(),
  assessment: sbar('assessment').optional(),
  recommendation: sbar('recommendation').optional(),
});

export const acknowledgeBody = z.object({ version });

// One day of the chart, in the hospital's time zone. Omitted: today.
export const ioChartQuery = z.object({ date: z.iso.date().optional() });

export const createIoEntryBody = z
  .object({
    recordedAt: z.coerce.date(),
    kind: z.enum(IO_KINDS),
    route: z.enum(IO_ROUTES),
    volumeMl: z.number().int('Volume: whole millilitres').min(1, 'Enter the volume in ml').max(MAX_ENTRY_ML, `At most ${MAX_ENTRY_ML} ml in one entry`),
    note: z.string().trim().max(300).nullish().transform((v) => v || null),
  })
  .refine((b) => (b.kind === 'INTAKE' ? (INTAKE_ROUTES as readonly string[]) : (OUTPUT_ROUTES as readonly string[])).includes(b.route), {
    path: ['route'],
    message: 'Choose a route for this kind: oral, IV or tube for intake; urine, drain, vomit or stool for output',
  });

export const markIoErrorBody = z.object({ version, reason: z.string().trim().min(3, 'Give the reason').max(300) });

export type CreateHandoverInput = z.infer<typeof createHandoverBody>;
export type UpdateHandoverInput = z.infer<typeof updateHandoverBody>;
export type CreateIoEntryInput = z.infer<typeof createIoEntryBody>;
export type ListHandoversQuery = z.infer<typeof listHandoversQuery>;
