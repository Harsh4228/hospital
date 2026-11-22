"use client";

import { useEffect } from "react";
import type { TimelineEvent, TimelineSourceProps } from "@/features/patients";
import { usePermission } from "@/shared/hooks/use-permission";
import { useAdmissions } from "../hooks/use-ipd";

// The patient's inpatient stays on their timeline: admission and discharge.
export function IpdTimelineSource({ patientId, onEvents }: TimelineSourceProps) {
  const allowed = usePermission("ipd.read");
  return allowed ? <Stays patientId={patientId} onEvents={onEvents} /> : null;
}

function Stays({ patientId, onEvents }: TimelineSourceProps) {
  const { admissions, loading } = useAdmissions({ patientId, pageSize: 50 });
  useEffect(() => {
    onEvents(
      loading
        ? null
        : admissions.flatMap((a): TimelineEvent[] => [
            {
              type: "admission",
              at: a.admittedAt,
              title: `Admitted to ${a.wardName}, bed ${a.bedCode}`,
              detail: a.reason,
              by: a.admittingDoctorName,
              href: `/ipd/${a.id}`,
            },
            ...(a.dischargedAt
              ? [{ type: "discharge" as const, at: a.dischargedAt, title: "Discharged", detail: null, by: null, href: `/ipd/${a.id}` }]
              : []),
          ]),
    );
  }, [admissions, loading, onEvents]);
  return null;
}
