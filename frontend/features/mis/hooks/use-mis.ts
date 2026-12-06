"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { misApi } from "../api/mis-api";
import { rangeError } from "../schemas/range";
import type { DateRange } from "../types";

export const misKeys = {
  all: ["mis"] as const,
  dashboard: (range: DateRange) => ["mis", "dashboard", range] as const,
  doctors: (range: DateRange) => ["mis", "doctors", range] as const,
  diseases: (range: DateRange) => ["mis", "diseases", range] as const,
};

const ready = (range: DateRange) => rangeError(range) === null;

export function useMisDashboard(range: DateRange) {
  return useQuery({ queryKey: misKeys.dashboard(range), queryFn: () => misApi.getDashboard(range), enabled: ready(range), placeholderData: keepPreviousData });
}

export function useDoctorPerformance(range: DateRange) {
  return useQuery({ queryKey: misKeys.doctors(range), queryFn: () => misApi.getDoctors(range), enabled: ready(range), placeholderData: keepPreviousData });
}

export function useDiseaseStats(range: DateRange) {
  return useQuery({ queryKey: misKeys.diseases(range), queryFn: () => misApi.getDiseases(range), enabled: ready(range), placeholderData: keepPreviousData });
}
