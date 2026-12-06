// Response types of the mis module, written to match backend/openapi.yaml
// (contract-check.ts fails tsc when they drift).

export interface DateRange {
  from: string;
  to: string;
}

export interface MisMetric {
  current: number | null;
  previous: number | null;
}

export interface MisRevenueGroup {
  id: string | null;
  name: string;
  billCount: number;
  totalMinor: number;
}

export interface MisServiceTypeRevenue {
  category: string;
  quantity: number;
  totalMinor: number;
}

export interface MisCount {
  key: string;
  count: number;
}

export interface MisTrendDay {
  day: string;
  revenueMinor: number | null;
  opdVisits: number | null;
}

export interface MisDashboard {
  from: string;
  to: string;
  previousFrom: string;
  previousTo: string;
  metrics: {
    opdVisits: MisMetric;
    admissions: MisMetric;
    discharges: MisMetric;
    alosDays: MisMetric;
    revenueMinor: MisMetric;
    collectedMinor: MisMetric;
    pharmacySalesMinor: MisMetric;
    labTests: MisMetric;
    imagingStudies: MisMetric;
    erCases: MisMetric;
  };
  bedOccupancy: { totalBeds: number; occupiedBeds: number; occupancyPercent: number };
  revenueByDepartment: MisRevenueGroup[];
  revenueByServiceType: MisServiceTypeRevenue[];
  erByTriage: MisCount[] | null;
  imagingByModality: MisCount[] | null;
  trend: MisTrendDay[];
  unavailable: string[];
}

export interface MisDoctorRow {
  doctorId: string;
  name: string;
  visits: number | null;
  completed: number | null;
  admissionsAdvised: number | null;
  averageWaitMinutes: number | null;
  revenueMinor: number;
}

export interface MisDoctorPerformance {
  from: string;
  to: string;
  doctors: MisDoctorRow[];
  unavailable: string[];
}

export interface MisDiseaseRow {
  diagnosis: string;
  icdCode: string | null;
  opdCount: number;
  ipdCount: number;
  total: number;
}

export interface MisDiseaseStats {
  from: string;
  to: string;
  diseases: MisDiseaseRow[];
  unavailable: string[];
}

export const SERVICE_TYPE_LABELS: Record<string, string> = {
  CONSULTATION: "Consultation",
  PROCEDURE: "Procedure",
  ROOM: "Room",
  LAB_TEST: "Lab test",
  IMAGING: "Imaging",
  NURSING: "Nursing",
  OTHER: "Other",
  PHARMACY: "Pharmacy",
};

export const MODALITY_LABELS: Record<string, string> = { XRAY: "X-ray", CT: "CT", MRI: "MRI", USG: "Ultrasound", OTHER: "Other" };
