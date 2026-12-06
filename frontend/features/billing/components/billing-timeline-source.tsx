"use client";

import { useEffect } from "react";
import type { TimelineEvent, TimelineSourceProps } from "@/features/patients";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatMoney } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useBills } from "../hooks/use-billing";
import { BILL_SOURCE_LABELS } from "../types";

// The patient's final bills on their timeline (drafts are still being made).
export function BillingTimelineSource({ patientId, onEvents }: TimelineSourceProps) {
  const allowed = usePermission("billing.read");
  const { hospital } = useSessionInfo();
  const bills = useBills({ page: 1, pageSize: 50, patientId, status: "FINAL" }, allowed);
  const data = bills.data?.data;
  useEffect(() => {
    if (!allowed) return;
    onEvents(
      data
        ? data.map(
            (b): TimelineEvent => ({
              type: "bill",
              at: b.finalisedAt ?? b.createdAt,
              title: `Bill ${b.billNumber ?? ""}, ${formatMoney(b.totalMinor, hospital.currency)}`.trim(),
              detail: `${BILL_SOURCE_LABELS[b.source]} · ${b.dueMinor > 0 ? `${formatMoney(b.dueMinor, hospital.currency)} due` : "paid"}`,
              by: null,
              href: `/billing/${b.id}`,
            }),
          )
        : null,
    );
  }, [allowed, data, hospital.currency, onEvents]);
  return null;
}
