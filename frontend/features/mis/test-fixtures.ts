import type { MisDashboard } from "./types";

const metric = (current: number | null, previous: number | null) => ({ current, previous });

export const dashboardFixture: MisDashboard = {
  from: "2026-11-01",
  to: "2026-11-02",
  previousFrom: "2026-10-30",
  previousTo: "2026-10-31",
  metrics: {
    opdVisits: metric(40, 30),
    admissions: metric(5, 3),
    discharges: metric(4, 3),
    alosDays: metric(null, null),
    revenueMinor: metric(80000, 40000),
    collectedMinor: metric(null, null),
    pharmacySalesMinor: metric(900, 900),
    labTests: metric(null, null),
    imagingStudies: metric(null, null),
    erCases: metric(null, null),
  },
  bedOccupancy: { totalBeds: 10, occupiedBeds: 7, occupancyPercent: 70 },
  revenueByDepartment: [{ id: "d1", name: "Medicine", billCount: 1, totalMinor: 80000 }],
  revenueByServiceType: [{ category: "CONSULTATION", quantity: 1, totalMinor: 80000 }],
  erByTriage: null,
  imagingByModality: null,
  trend: [
    { day: "2026-11-01", revenueMinor: null, opdVisits: null },
    { day: "2026-11-02", revenueMinor: null, opdVisits: null },
  ],
  unavailable: ["alosDays", "collectedMinor", "erCases", "footfallTrend", "imagingStudies", "labTests", "revenueTrend"],
};
