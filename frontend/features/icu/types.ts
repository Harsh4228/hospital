// Matches backend/openapi.yaml: IcuEntry, IcuPatient, IcuFlowsheet.

export const VENT_MODES = ["VC", "PC", "SIMV", "PSV", "CPAP", "BIPAP", "HFNC"] as const;
export type VentMode = (typeof VENT_MODES)[number];

export type Flag = "LOW" | "HIGH";
export type FlaggedReading = "heartRate" | "systolic" | "diastolic" | "map" | "spo2" | "respRate" | "temperatureC" | "gcs";

export interface IcuEntry {
  id: string;
  recordedAt: string;
  heartRate: number | null;
  systolic: number | null;
  diastolic: number | null;
  map: number | null;
  spo2: number | null;
  respRate: number | null;
  temperatureC: number | null;
  gcs: number | null;
  urineMl: number | null;
  ventMode: string | null;
  fio2: number | null;
  peep: number | null;
  tidalVolumeMl: number | null;
  ventRate: number | null;
  note: string | null;
  flags: Partial<Record<FlaggedReading, Flag>>;
  enteredInError: boolean;
  errorReason: string | null;
  recordedBy: string | null;
  createdAt: string;
  version: number;
}

export interface IcuPatient {
  admissionId: string;
  patient: { id?: string; mrn?: string; fullName?: string };
  wardName: string;
  bedCode: string;
  admittedAt: string;
  lastEntry: IcuEntry | null;
}

export interface IcuPatientList {
  totalBeds: number;
  patients: IcuPatient[];
}

export interface IcuFlowsheet {
  date: string;
  timezone: string;
  admission: { id: string; admissionNumber: string; status: string; wardName: string; bedCode: string };
  patient: { id?: string; mrn?: string; fullName?: string };
  entries: IcuEntry[];
  totals: { urineMl: number; hoursCharted: number };
  ranges: Record<string, number[]>;
}

// Rows of the flowsheet grid, in the order nurses read them.
export const FLOWSHEET_ROWS: { key: keyof IcuEntry; label: string; unit: string; group: "vitals" | "output" | "ventilator" }[] = [
  { key: "heartRate", label: "Heart rate", unit: "/min", group: "vitals" },
  { key: "systolic", label: "BP systolic", unit: "mmHg", group: "vitals" },
  { key: "diastolic", label: "BP diastolic", unit: "mmHg", group: "vitals" },
  { key: "map", label: "MAP", unit: "mmHg", group: "vitals" },
  { key: "spo2", label: "SpO2", unit: "%", group: "vitals" },
  { key: "respRate", label: "Resp. rate", unit: "/min", group: "vitals" },
  { key: "temperatureC", label: "Temperature", unit: "°C", group: "vitals" },
  { key: "gcs", label: "GCS", unit: "/15", group: "vitals" },
  { key: "urineMl", label: "Urine", unit: "ml", group: "output" },
  { key: "ventMode", label: "Vent mode", unit: "", group: "ventilator" },
  { key: "fio2", label: "FiO2", unit: "%", group: "ventilator" },
  { key: "peep", label: "PEEP", unit: "cmH2O", group: "ventilator" },
  { key: "tidalVolumeMl", label: "Tidal volume", unit: "ml", group: "ventilator" },
  { key: "ventRate", label: "Vent rate", unit: "/min", group: "ventilator" },
];

export const FLAG_WORD: Record<Flag, string> = { LOW: "Low", HIGH: "High" };
