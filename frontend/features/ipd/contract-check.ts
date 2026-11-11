import type { paths } from '@/shared/api/openapi';
import type {
  CreateIpdAdmissionInput,
  CreateIpdDischargeSummaryInput,
  CreateIpdMedicationOrderInput,
  CreateIpdNoteInput,
  IpdAdmissionDetail,
  IpdAdmissionSummary,
  IpdDischargeSummaryDetail,
  IpdMedicationOrderDetail,
  IpdNoteDetail,
  IpdRunningBillDetail,
} from './types';

// Compile-time checks against OpenAPI definitions
type AssertSubtype<T extends Expected, Expected> = T;

export type _CheckAdmissionsList = AssertSubtype<
  paths['/ipd/admissions']['get']['responses']['200']['content']['application/json']['data'],
  IpdAdmissionSummary[]
>;

export type _CheckAdmissionDetail = AssertSubtype<
  paths['/ipd/admissions/{id}']['get']['responses']['200']['content']['application/json']['data'],
  IpdAdmissionDetail
>;

export type _CheckCreateAdmission = AssertSubtype<
  paths['/ipd/admissions']['post']['requestBody']['content']['application/json'],
  CreateIpdAdmissionInput
>;

export type _CheckNotesList = AssertSubtype<
  paths['/ipd/admissions/{id}/notes']['get']['responses']['200']['content']['application/json']['data'],
  IpdNoteDetail[]
>;

export type _CheckCreateNote = AssertSubtype<
  paths['/ipd/admissions/{id}/notes']['post']['requestBody']['content']['application/json'],
  CreateIpdNoteInput
>;

export type _CheckMedicationsList = AssertSubtype<
  paths['/ipd/admissions/{id}/medications']['get']['responses']['200']['content']['application/json']['data'],
  IpdMedicationOrderDetail[]
>;

export type _CheckCreateMedication = AssertSubtype<
  paths['/ipd/admissions/{id}/medications']['post']['requestBody']['content']['application/json'],
  CreateIpdMedicationOrderInput
>;

export type _CheckRunningBill = AssertSubtype<
  paths['/ipd/admissions/{id}/bill']['get']['responses']['200']['content']['application/json']['data'],
  IpdRunningBillDetail
>;

export type _CheckCreateDischargeSummary = AssertSubtype<
  paths['/ipd/admissions/{id}/discharge-summary']['post']['requestBody']['content']['application/json'],
  CreateIpdDischargeSummaryInput
>;

export type _CheckDischargeSummaryDetail = AssertSubtype<
  IpdDischargeSummaryDetail,
  paths['/ipd/admissions/{id}']['get']['responses']['200']['content']['application/json']['data']['dischargeSummary']
>;
