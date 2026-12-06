import { apiRequest } from "@/shared/lib/api-client";
import type { DateRange, MisDashboard, MisDiseaseStats, MisDoctorPerformance } from "../types";

const unwrap = <T,>(res: { data: T }) => res.data;

export const misApi = {
  getDashboard: (range: DateRange) => apiRequest<{ data: MisDashboard }>("/mis/dashboard", { query: { ...range } }).then(unwrap),
  getDoctors: (range: DateRange) => apiRequest<{ data: MisDoctorPerformance }>("/mis/doctors", { query: { ...range } }).then(unwrap),
  getDiseases: (range: DateRange) => apiRequest<{ data: MisDiseaseStats }>("/mis/diseases", { query: { ...range } }).then(unwrap),
};
