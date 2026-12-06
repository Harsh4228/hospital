"use client";

import { StatusPill } from "@/shared/components/status-pill";
import type { Column } from "@/shared/components/data-table";
import { formatDateTime } from "@/shared/lib/format";
import { TRIP_STATUS, TRIP_TYPE_LABELS, type AmbulanceTrip } from "../types";

export const patientLabel = (t: AmbulanceTrip) => t.patient?.fullName ?? t.patientName ?? "Not known yet";

// Columns shared by the dispatch board and the trips list.
export function tripColumns(timezone: string): Column<AmbulanceTrip>[] {
  return [
    { key: "number", header: "Trip", sortKey: "tripNumber", cell: (t) => <span className="font-mono">{t.tripNumber}</span> },
    { key: "type", header: "Type", cell: (t) => TRIP_TYPE_LABELS[t.tripType] },
    {
      key: "patient",
      header: "Patient",
      cell: (t) => (
        <span className="flex flex-col">
          <span>{patientLabel(t)}</span>
          {t.patient && <span className="font-mono text-caption text-ink-muted">{t.patient.mrn}</span>}
        </span>
      ),
    },
    { key: "pickup", header: "Pickup", cell: (t) => t.pickupAddress },
    { key: "vehicle", header: "Ambulance", cell: (t) => (t.vehicle ? <span className="font-mono">{t.vehicle.registrationNo}</span> : "Not assigned") },
    { key: "requested", header: "Booked at", sortKey: "requestedAt", cell: (t) => <span className="font-mono text-label whitespace-nowrap">{formatDateTime(t.requestedAt, timezone)}</span> },
    { key: "status", header: "Status", cell: (t) => <StatusPill tone={TRIP_STATUS[t.status].tone}>{TRIP_STATUS[t.status].label}</StatusPill> },
  ];
}
