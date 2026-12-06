// Response types, written to match backend/openapi.yaml (EMR schemas).

export const PROBLEM_STATUSES = ["ACTIVE", "RESOLVED"] as const;
export type ProblemStatus = (typeof PROBLEM_STATUSES)[number];
export const PROBLEM_STATUS_LABELS: Record<ProblemStatus, string> = { ACTIVE: "Active", RESOLVED: "Resolved" };

export interface EmrProblem {
  id: string;
  patientId: string;
  title: string;
  icd10Code: string | null;
  onsetDate: string | null;
  status: ProblemStatus;
  resolvedDate: string | null;
  notes: string | null;
  enteredInError: boolean;
  errorReason: string | null;
  errorAt: string | null;
  errorByName: string | null;
  recordedByName: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface EmrSummary {
  patient: { id: string; mrn: string; fullName: string; gender: string | null; dateOfBirth: string; deceasedAt: string | null };
  allergies: string[] | null;
  activeProblems: EmrProblem[];
  opdVisits: { id: string; visitNumber: string; status: "IN_PROGRESS" | "COMPLETED"; doctorName: string | null; startedAt: string; completedAt: string | null }[] | null;
  admissions:
    | { id: string; admissionNumber: string; status: string; reason: string | null; doctorName: string; wardName: string; bedCode: string; admittedAt: string; dischargedAt: string | null }[]
    | null;
  labResults:
    | {
        orderId: string;
        orderNumber: string;
        verifiedAt: string | null;
        testName: string;
        parameterName: string;
        value: string;
        unit: string | null;
        referenceRange: string | null;
        flag: "NORMAL" | "L" | "H" | "LL" | "HH" | null;
      }[]
    | null;
  vitals:
    | {
        id: string;
        recordedAt: string;
        systolic: number | null;
        diastolic: number | null;
        pulse: number | null;
        respiratoryRate: number | null;
        temperatureC: number | null;
        spo2: number | null;
        weightKg: number | null;
      }[]
    | null;
}

export interface ProblemsQuery {
  page: number;
  pageSize: number;
  search?: string;
  sort?: string;
  status?: ProblemStatus;
}
