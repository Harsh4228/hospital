"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { reportsApi } from "../api/reports-api";
import type { DateRange, PendingDuesQuery } from "../types";

export const reportsKeys = {
  all: ["reports"] as const,
  dailySummary: (date: string) => ["reports", "daily-summary", date] as const,
  revenue: (range: DateRange) => ["reports", "revenue", range] as const,
  bedOccupancy: ["reports", "bed-occupancy"] as const,
  pharmacy: (range: DateRange) => ["reports", "pharmacy", range] as const,
  pendingDues: (query: PendingDuesQuery) => ["reports", "pending-dues", query] as const,
};

// A range is ready once both ends are set and in order.
const validRange = (range: DateRange) => Boolean(range.from && range.to && range.from <= range.to);

export function useDailySummary(date: string) {
  return useQuery({ queryKey: reportsKeys.dailySummary(date), queryFn: () => reportsApi.getDailySummary(date), enabled: Boolean(date), placeholderData: keepPreviousData });
}

export function useRevenueReport(range: DateRange) {
  return useQuery({ queryKey: reportsKeys.revenue(range), queryFn: () => reportsApi.getRevenue(range), enabled: validRange(range), placeholderData: keepPreviousData });
}

export function useBedOccupancy() {
  return useQuery({ queryKey: reportsKeys.bedOccupancy, queryFn: reportsApi.getBedOccupancy });
}

export function usePharmacyReport(range: DateRange) {
  return useQuery({ queryKey: reportsKeys.pharmacy(range), queryFn: () => reportsApi.getPharmacy(range), enabled: validRange(range), placeholderData: keepPreviousData });
}

export function usePendingDues(query: PendingDuesQuery) {
  return useQuery({ queryKey: reportsKeys.pendingDues(query), queryFn: () => reportsApi.listPendingDues(query), placeholderData: keepPreviousData });
}
