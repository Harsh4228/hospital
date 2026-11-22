"use client";

import { useEffect } from "react";
import type { TimelineEvent, TimelineSourceProps } from "@/features/patients";
import { usePermission } from "@/shared/hooks/use-permission";
import { useLabOrders } from "../hooks/use-lab";
import { LAB_ORDER_STATUS_INFO } from "../types";

// The patient's lab orders on their timeline (passed in by the patient page).
export function LabTimelineSource({ patientId, onEvents }: TimelineSourceProps) {
  const allowed = usePermission("lab.read");
  const orders = useLabOrders({ page: 1, pageSize: 50, patientId }, { enabled: allowed });
  const data = orders.data?.data;
  useEffect(() => {
    if (!allowed) return;
    onEvents(
      data
        ? data.map(
            (o): TimelineEvent => ({
              type: "lab",
              at: o.createdAt,
              title: `Lab order, ${o.itemCount} test${o.itemCount === 1 ? "" : "s"}`,
              detail: `${LAB_ORDER_STATUS_INFO[o.status].label}${o.hasCritical ? " · critical result" : o.hasAbnormal ? " · abnormal result" : ""}`,
              by: o.orderingDoctorName ?? null,
              href: `/lab/orders/${o.id}`,
            }),
          )
        : null,
    );
  }, [allowed, data, onEvents]);
  return null;
}
