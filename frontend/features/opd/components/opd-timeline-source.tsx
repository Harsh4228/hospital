"use client";

import { useEffect } from "react";
import type { TimelineEvent, TimelineSourceProps } from "@/features/patients";
import { usePermission } from "@/shared/hooks/use-permission";
import { useOpdVisits } from "../hooks/use-opd";
import { VISIT_TYPE_LABELS } from "../types";

// The patient's OPD visits on their timeline (passed in by the patient page).
export function OpdTimelineSource({ patientId, onEvents }: TimelineSourceProps) {
  const allowed = usePermission("opd.visits.list");
  const visits = useOpdVisits({ page: 1, pageSize: 50, patientId, sort: "-startedAt" }, { enabled: allowed });
  const data = visits.data?.data;
  useEffect(() => {
    if (!allowed) return;
    onEvents(
      data
        ? data.map(
            (v): TimelineEvent => ({
              type: "visit",
              at: v.startedAt,
              title: `OPD visit${v.doctor.name ? ` with ${v.doctor.name}` : ""}`,
              detail: `${VISIT_TYPE_LABELS[v.visitType]} · ${v.status === "COMPLETED" ? "completed" : "in progress"}`,
              by: null,
              href: `/opd/visits/${v.id}`,
            }),
          )
        : null,
    );
  }, [allowed, data, onEvents]);
  return null;
}
