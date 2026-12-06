// The module demo steps run by demo-data.ts after the core hospital (patients, OPD, lab, pharmacy,
// IPD, emergency, store) exists. Each step reads the shared DemoContext so its records link to the
// same patients, admissions, staff and stock. Add a step here for a new module.
import type { DemoStep } from './context.ts';
import { clinicalDemo } from './clinical.ts';
import { operationsDemo } from './operations.ts';
import { recordsDemo } from './records.ts';

export const DEMO_STEPS: [string, DemoStep][] = [
  ['CSSD, operation theatre, ICU, nursing, MLC and pharmacy extras', clinicalDemo],
  ['Problem lists, antenatal care, dialysis and physiotherapy', recordsDemo],
  ['Store orders, insurance, accounts, HR, diet, housekeeping, assets, ambulance, mortuary, CRM, quality, portal', operationsDemo],
];
