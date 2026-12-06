// Response types of the specialty module, written to match backend/openapi.yaml
// (contract-check.ts fails tsc when they drift).
import type { Tone } from "@/shared/components/status-pill";

export interface PatientRef {
  id: string;
  mrn: string;
  fullName: string;
}

export interface Gestation {
  weeks: number;
  days: number;
  totalDays: number;
}

interface ErrorMarked {
  enteredInError: boolean;
  errorReason: string | null;
  errorAt: string | null;
}

export const RISK_FLAGS = [
  "PREVIOUS_CSECTION",
  "HYPERTENSION",
  "GESTATIONAL_DIABETES",
  "DIABETES",
  "ANAEMIA",
  "MULTIPLE_PREGNANCY",
  "PREVIOUS_STILLBIRTH",
  "RH_NEGATIVE",
  "ELDERLY_PRIMI",
  "TEENAGE",
  "THYROID",
  "OTHER",
] as const;
export type RiskFlag = (typeof RISK_FLAGS)[number];
export const RISK_LABELS: Record<RiskFlag, string> = {
  PREVIOUS_CSECTION: "Previous C-section",
  HYPERTENSION: "Hypertension",
  GESTATIONAL_DIABETES: "Gestational diabetes",
  DIABETES: "Diabetes",
  ANAEMIA: "Anaemia",
  MULTIPLE_PREGNANCY: "Multiple pregnancy",
  PREVIOUS_STILLBIRTH: "Previous stillbirth",
  RH_NEGATIVE: "Rh negative",
  ELDERLY_PRIMI: "Elderly primigravida",
  TEENAGE: "Teenage pregnancy",
  THYROID: "Thyroid disorder",
  OTHER: "Other",
};

export const PRESENTATIONS = ["CEPHALIC", "BREECH", "TRANSVERSE", "OBLIQUE", "NOT_DETERMINED"] as const;
export const PRESENTATION_LABELS: Record<(typeof PRESENTATIONS)[number], string> = { CEPHALIC: "Cephalic", BREECH: "Breech", TRANSVERSE: "Transverse", OBLIQUE: "Oblique", NOT_DETERMINED: "Not determined" };
export const OEDEMA_GRADES = ["NONE", "MILD", "MODERATE", "SEVERE"] as const;
export const OEDEMA_LABELS: Record<(typeof OEDEMA_GRADES)[number], string> = { NONE: "None", MILD: "Mild", MODERATE: "Moderate", SEVERE: "Severe" };

export type PregnancyStatus = "ONGOING" | "DELIVERED" | "CLOSED";
export const PREGNANCY_STATUS: Record<PregnancyStatus, { label: string; tone: Tone }> = {
  ONGOING: { label: "Ongoing", tone: "primary" },
  DELIVERED: { label: "Delivered", tone: "success" },
  CLOSED: { label: "Closed", tone: "neutral" },
};

export interface AncVisit extends ErrorMarked {
  id: string;
  visitDate: string;
  gestation: Gestation | null;
  bpSystolic: number | null;
  bpDiastolic: number | null;
  highBp: boolean;
  weightKg: number | null;
  fundalHeightCm: number | null;
  fetalHeartRate: number | null;
  presentation: string | null;
  oedema: string | null;
  note: string | null;
  recordedByName: string | null;
  createdAt: string;
  version: number;
}

export interface Pregnancy extends ErrorMarked {
  id: string;
  patient: PatientRef;
  lmp: string;
  edd: string;
  eddCorrected: boolean;
  gravida: number;
  para: number;
  living: number;
  abortions: number;
  riskFlags: string[];
  status: PregnancyStatus;
  endedOn: string | null;
  outcomeNote: string | null;
  note: string | null;
  gestationToday: Gestation | null;
  visitCount: number;
  lastVisitDate: string | null;
  highBpVisits: number;
  createdAt: string;
  version: number;
  visits: AncVisit[];
}

export const ACCESS_TYPES = ["AV_FISTULA", "AV_GRAFT", "CATHETER"] as const;
export type AccessType = (typeof ACCESS_TYPES)[number];
export const ACCESS_LABELS: Record<AccessType, string> = { AV_FISTULA: "AV fistula", AV_GRAFT: "AV graft", CATHETER: "Catheter" };

export interface DialysisSession extends ErrorMarked {
  id: string;
  patient: PatientRef;
  sessionDate: string;
  machine: string | null;
  accessType: AccessType;
  preWeightKg: number;
  postWeightKg: number | null;
  weightLossKg: number | null;
  preBpSystolic: number | null;
  preBpDiastolic: number | null;
  postBpSystolic: number | null;
  postBpDiastolic: number | null;
  ufGoalMl: number | null;
  ufRemovedMl: number | null;
  durationMinutes: number | null;
  heparinUnits: number | null;
  complications: string | null;
  nurse: { id: string; name: string | null };
  note: string | null;
  createdAt: string;
  version: number;
}

export type PlanStatus = "ACTIVE" | "COMPLETED" | "DISCONTINUED";
export const PLAN_STATUS: Record<PlanStatus, { label: string; tone: Tone }> = {
  ACTIVE: { label: "Active", tone: "primary" },
  COMPLETED: { label: "Completed", tone: "success" },
  DISCONTINUED: { label: "Discontinued", tone: "neutral" },
};

export interface PhysioSession extends ErrorMarked {
  id: string;
  sessionDate: string;
  modalities: string;
  exercises: string | null;
  painBefore: number | null;
  painAfter: number | null;
  note: string | null;
  recordedByName: string | null;
  createdAt: string;
  version: number;
}

export interface PhysioPlan extends ErrorMarked {
  id: string;
  patient: PatientRef;
  diagnosis: string;
  goals: string;
  frequency: string;
  plannedSessions: number;
  sessionsDone: number;
  startDate: string;
  status: PlanStatus;
  note: string | null;
  createdAt: string;
  version: number;
  sessions: PhysioSession[];
}

interface ListQuery {
  page: number;
  pageSize: number;
  search?: string;
  sort?: string;
  patientId?: string;
}
export type PregnanciesQuery = ListQuery & { status?: PregnancyStatus };
export type DialysisQuery = ListQuery & { from?: string; to?: string };
export type PlansQuery = ListQuery & { status?: PlanStatus };

export const formatGestation = (g: Gestation | null) => (g ? `${g.weeks}+${g.days} wk` : "—");
