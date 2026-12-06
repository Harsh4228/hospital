"use client";

import { useEffect } from "react";
import type { TimelineEvent, TimelineSourceProps } from "@/features/patients";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatMoney } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useSales } from "../hooks/use-pharmacy";

// Medicines dispensed or sold to the patient, on their timeline.
export function PharmacyTimelineSource({ patientId, onEvents }: TimelineSourceProps) {
  const allowed = usePermission("pharmacy.read");
  return allowed ? <Sales patientId={patientId} onEvents={onEvents} /> : null;
}

function Sales({ patientId, onEvents }: TimelineSourceProps) {
  const { hospital } = useSessionInfo();
  const sales = useSales({ page: 1, pageSize: 50, patientId });
  const data = sales.data?.data;
  useEffect(() => {
    onEvents(
      data
        ? data.map(
            (s): TimelineEvent => ({
              type: "medicines",
              at: s.createdAt,
              title: `Medicines given, ${s.itemCount} item${s.itemCount === 1 ? "" : "s"}`,
              detail: `${s.prescriptionId ? "From a prescription" : "Counter sale"} · ${formatMoney(s.totalMinor, hospital.currency)}`,
              by: null,
              href: `/pharmacy/sales/${s.id}`,
            }),
          )
        : null,
    );
  }, [data, hospital.currency, onEvents]);
  return null;
}
