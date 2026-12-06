import { apiRequest } from "@/shared/lib/api-client";
import type { IcuEntry, IcuFlowsheet, IcuPatientList, VentMode } from "../types";

const unwrap = <T,>(res: { data: T }) => res.data;

export interface IcuEntryBody {
  recordedAt: string;
  heartRate: number | null;
  systolic: number | null;
  diastolic: number | null;
  spo2: number | null;
  respRate: number | null;
  temperatureC: number | null;
  gcs: number | null;
  urineMl: number | null;
  ventMode: VentMode | null;
  fio2: number | null;
  peep: number | null;
  tidalVolumeMl: number | null;
  ventRate: number | null;
  note: string | null;
}

export const icuApi = {
  patients: () => apiRequest<{ data: IcuPatientList }>("/icu/patients").then(unwrap),
  flowsheet: (admissionId: string, date?: string) =>
    apiRequest<{ data: IcuFlowsheet }>(`/icu/admissions/${admissionId}/flowsheet`, { query: date ? { date } : {} }).then(unwrap),
  addEntry: (admissionId: string, body: IcuEntryBody, idempotencyKey?: string) =>
    apiRequest<{ data: IcuEntry }>(`/icu/admissions/${admissionId}/flowsheet`, { method: "POST", body, idempotencyKey }).then(unwrap),
  markError: (admissionId: string, entry: IcuEntry, reason: string) =>
    apiRequest<{ data: IcuEntry }>(`/icu/admissions/${admissionId}/flowsheet/${entry.id}/entered-in-error`, {
      method: "POST",
      body: { version: entry.version, reason },
    }).then(unwrap),
};
