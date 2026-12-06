import { z } from 'zod';
import { version } from '../../common/optimistic-lock.ts';

export const VENT_MODES = ['VC', 'PC', 'SIMV', 'PSV', 'CPAP', 'BIPAP', 'HFNC'] as const;

const reading = (min: number, max: number, label: string) =>
  z
    .number()
    .int(`${label}: whole number`)
    .min(min, `${label} must be between ${min} and ${max}`)
    .max(max, `${label} must be between ${min} and ${max}`)
    .nullish()
    .transform((v) => v ?? null);

export const admissionParams = z.object({ admissionId: z.uuid() });
export const entryParams = z.object({ admissionId: z.uuid(), entryId: z.uuid() });

// One day of the chart, in the hospital's time zone. Omitted: today.
export const flowsheetQuery = z.object({ date: z.iso.date().optional() });

export const createEntryBody = z
  .object({
    recordedAt: z.coerce.date(),
    heartRate: reading(20, 250, 'Heart rate'),
    systolic: reading(40, 260, 'Systolic BP'),
    diastolic: reading(20, 160, 'Diastolic BP'),
    spo2: reading(50, 100, 'SpO2'),
    respRate: reading(4, 60, 'Respiratory rate'),
    temperatureC: z.number().min(30).max(43).nullish().transform((v) => v ?? null),
    gcs: reading(3, 15, 'GCS'),
    urineMl: reading(0, 2000, 'Urine output'),
    ventMode: z.enum(VENT_MODES).nullish().transform((v) => v ?? null),
    fio2: reading(21, 100, 'FiO2'),
    peep: reading(0, 25, 'PEEP'),
    tidalVolumeMl: reading(100, 1000, 'Tidal volume'),
    ventRate: reading(4, 40, 'Ventilator rate'),
    note: z.string().trim().max(500).nullish().transform((v) => v || null),
  })
  .refine((b) => b.systolic === null || b.diastolic === null || b.systolic > b.diastolic, {
    path: ['diastolic'],
    message: 'Diastolic must be lower than systolic',
  })
  .refine((b) => Object.entries(b).some(([k, v]) => k !== 'recordedAt' && k !== 'note' && v !== null), {
    path: ['heartRate'],
    message: 'Enter at least one reading',
  });

export const markEntryErrorBody = z.object({ version, reason: z.string().trim().min(3, 'Give the reason').max(300) });

export type CreateEntryInput = z.infer<typeof createEntryBody>;
