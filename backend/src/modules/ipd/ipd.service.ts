import { admissionsService } from './admissions.service.ts';
import { dischargeService } from './discharge.service.ts';
import { medicationService } from './medication.service.ts';

export const ipdService = {
  ...admissionsService,
  ...medicationService,
  ...dischargeService,
};
