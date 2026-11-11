import type { components } from '@/shared/api/openapi';

export type IpdAdmissionSummary = components['schemas']['IpdAdmissionSummary'];
export type IpdAdmissionDetail = components['schemas']['IpdAdmissionDetail'];
export type CreateIpdAdmissionInput = components['schemas']['CreateIpdAdmissionInput'];
export type TransferIpdBedInput = components['schemas']['TransferIpdBedInput'];
export type IpdNoteDetail = components['schemas']['IpdNoteDetail'];
export type CreateIpdNoteInput = components['schemas']['CreateIpdNoteInput'];
export type MarkIpdNoteErrorInput = components['schemas']['MarkIpdNoteErrorInput'];
export type IpdMedicationOrderDetail = components['schemas']['IpdMedicationOrderDetail'];
export type IpdMedicationDoseDetail = components['schemas']['IpdMedicationDoseDetail'];
export type CreateIpdMedicationOrderInput = components['schemas']['CreateIpdMedicationOrderInput'];
export type StopIpdMedicationOrderInput = components['schemas']['StopIpdMedicationOrderInput'];
export type RecordIpdMedicationDoseInput = components['schemas']['RecordIpdMedicationDoseInput'];
export type IpdRunningBillDetail = components['schemas']['IpdRunningBillDetail'];
export type IpdDischargeSummaryDetail = components['schemas']['IpdDischargeSummaryDetail'];
export type CreateIpdDischargeSummaryInput = components['schemas']['CreateIpdDischargeSummaryInput'];
export type DischargeIpdAdmissionInput = components['schemas']['DischargeIpdAdmissionInput'];

export type IpdAdmissionStatus = 'ADMITTED' | 'DISCHARGED';
export type IpdNoteKind = 'ROUND' | 'PROGRESS' | 'NURSING';
export type IpdDoseStatus = 'GIVEN' | 'HELD' | 'MISSED';
