import { apiRequest } from '@/shared/lib/api-client';
import type {
  CreateIpdAdmissionInput,
  CreateIpdDischargeSummaryInput,
  CreateIpdMedicationOrderInput,
  CreateIpdNoteInput,
  DischargeIpdAdmissionInput,
  IpdAdmissionDetail,
  IpdAdmissionStatus,
  IpdAdmissionSummary,
  IpdDischargeSummaryDetail,
  IpdMedicationDoseDetail,
  IpdMedicationOrderDetail,
  IpdNoteDetail,
  IpdRunningBillDetail,
  MarkIpdNoteErrorInput,
  RecordIpdMedicationDoseInput,
  StopIpdMedicationOrderInput,
  TransferIpdBedInput,
} from '../types';

export const ipdApi = {
  listAdmissions(query?: {
    status?: IpdAdmissionStatus;
    patientId?: string;
    wardId?: string;
    doctorId?: string;
    search?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{ data: IpdAdmissionSummary[]; page: number; pageSize: number; total: number }> {
    const params = new URLSearchParams();
    if (query?.status) params.append('status', query.status);
    if (query?.patientId) params.append('patientId', query.patientId);
    if (query?.wardId) params.append('wardId', query.wardId);
    if (query?.doctorId) params.append('doctorId', query.doctorId);
    if (query?.search) params.append('search', query.search);
    if (query?.page) params.append('page', String(query.page));
    if (query?.pageSize) params.append('pageSize', String(query.pageSize));

    const qs = params.toString();
    return apiRequest<{ data: IpdAdmissionSummary[]; page: number; pageSize: number; total: number }>(
      `/ipd/admissions${qs ? `?${qs}` : ''}`,
    );
  },

  admit(body: CreateIpdAdmissionInput, idempotencyKey?: string): Promise<{ data: IpdAdmissionDetail }> {
    return apiRequest<{ data: IpdAdmissionDetail }>('/ipd/admissions', { method: 'POST', body, idempotencyKey });
  },

  getAdmission(id: string): Promise<{ data: IpdAdmissionDetail }> {
    return apiRequest<{ data: IpdAdmissionDetail }>(`/ipd/admissions/${id}`);
  },

  transferBed(id: string, body: TransferIpdBedInput, idempotencyKey?: string): Promise<{ data: IpdAdmissionDetail }> {
    return apiRequest<{ data: IpdAdmissionDetail }>(`/ipd/admissions/${id}/transfer`, { method: 'POST', body, idempotencyKey });
  },

  listNotes(id: string): Promise<{ data: IpdNoteDetail[] }> {
    return apiRequest<{ data: IpdNoteDetail[] }>(`/ipd/admissions/${id}/notes`);
  },

  addNote(id: string, body: CreateIpdNoteInput, idempotencyKey?: string): Promise<{ data: IpdNoteDetail }> {
    return apiRequest<{ data: IpdNoteDetail }>(`/ipd/admissions/${id}/notes`, { method: 'POST', body, idempotencyKey });
  },

  markNoteError(id: string, noteId: string, body: MarkIpdNoteErrorInput, idempotencyKey?: string): Promise<{ data: IpdNoteDetail }> {
    return apiRequest<{ data: IpdNoteDetail }>(`/ipd/admissions/${id}/notes/${noteId}/error`, { method: 'POST', body, idempotencyKey });
  },

  listMedications(id: string): Promise<{ data: IpdMedicationOrderDetail[] }> {
    return apiRequest<{ data: IpdMedicationOrderDetail[] }>(`/ipd/admissions/${id}/medications`);
  },

  orderMedication(id: string, body: CreateIpdMedicationOrderInput, idempotencyKey?: string): Promise<{ data: IpdMedicationOrderDetail }> {
    return apiRequest<{ data: IpdMedicationOrderDetail }>(`/ipd/admissions/${id}/medications`, { method: 'POST', body, idempotencyKey });
  },

  stopMedicationOrder(id: string, orderId: string, body: StopIpdMedicationOrderInput, idempotencyKey?: string): Promise<{ data: IpdMedicationOrderDetail }> {
    return apiRequest<{ data: IpdMedicationOrderDetail }>(`/ipd/admissions/${id}/medications/${orderId}/stop`, { method: 'POST', body, idempotencyKey });
  },

  recordDose(id: string, orderId: string, body: RecordIpdMedicationDoseInput, idempotencyKey?: string): Promise<{ data: IpdMedicationDoseDetail }> {
    return apiRequest<{ data: IpdMedicationDoseDetail }>(`/ipd/admissions/${id}/medications/${orderId}/doses`, { method: 'POST', body, idempotencyKey });
  },

  getRunningBill(id: string): Promise<{ data: IpdRunningBillDetail }> {
    return apiRequest<{ data: IpdRunningBillDetail }>(`/ipd/admissions/${id}/bill`);
  },

  saveDischargeSummary(id: string, body: CreateIpdDischargeSummaryInput, idempotencyKey?: string): Promise<{ data: IpdDischargeSummaryDetail }> {
    return apiRequest<{ data: IpdDischargeSummaryDetail }>(`/ipd/admissions/${id}/discharge-summary`, { method: 'POST', body, idempotencyKey });
  },

  finaliseBill(id: string, version: number, idempotencyKey?: string): Promise<{ data: IpdRunningBillDetail }> {
    return apiRequest<{ data: IpdRunningBillDetail }>(`/ipd/admissions/${id}/bill/finalise`, { method: 'POST', body: { version }, idempotencyKey });
  },

  discharge(id: string, body: DischargeIpdAdmissionInput, idempotencyKey?: string): Promise<{ data: IpdAdmissionDetail }> {
    return apiRequest<{ data: IpdAdmissionDetail }>(`/ipd/admissions/${id}/discharge`, { method: 'POST', body, idempotencyKey });
  },
};

