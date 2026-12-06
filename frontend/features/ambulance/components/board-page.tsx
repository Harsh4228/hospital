"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DataTable, type Column } from "@/shared/components/data-table";
import { PageHeader } from "@/shared/components/page-header";
import { StatCard } from "@/shared/components/stat-card";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useAmbulanceBoard } from "../hooks/use-ambulance";
import { VEHICLE_STATUS, VEHICLE_TYPE_LABELS, type AmbulanceVehicle } from "../types";
import { NewTripDialog } from "./new-trip-dialog";
import { tripColumns } from "./trip-cells";

export function AmbulanceBoardPage() {
  const { hospital } = useSessionInfo();
  const canManage = usePermission("ambulance.manage");
  const board = useAmbulanceBoard();
  const [booking, setBooking] = useState(false);
  const counts = board.data?.counts;

  const vehicleColumns: Column<AmbulanceVehicle>[] = [
    { key: "reg", header: "Ambulance", cell: (v) => <span className="font-mono">{v.registrationNo}</span> },
    { key: "type", header: "Type", cell: (v) => VEHICLE_TYPE_LABELS[v.vehicleType] },
    { key: "status", header: "Status", cell: (v) => <StatusPill tone={VEHICLE_STATUS[v.status].tone}>{VEHICLE_STATUS[v.status].label}</StatusPill> },
  ];

  return (
    <>
      <PageHeader
        title="Ambulance board"
        description="Trips on the go and which ambulances are free."
        actions={
          canManage && (
            <Button onClick={() => setBooking(true)}>
              <Plus size={18} aria-hidden /> Book ambulance
            </Button>
          )
        }
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Available" value={counts?.available ?? 0} meta="Ready to dispatch" loading={board.isPending} />
        <StatCard label="On a trip" value={counts?.onTrip ?? 0} meta="Out on the road" loading={board.isPending} />
        <StatCard label="Maintenance" value={counts?.maintenance ?? 0} meta="Not in service" loading={board.isPending} />
      </div>
      <Card title="Active trips" description="Requested, dispatched, and patient on board. Open one to dispatch or update it.">
        <DataTable
          caption="Active trips"
          columns={tripColumns(hospital.timezone)}
          rows={board.data?.activeTrips}
          rowKey={(t) => t.id}
          rowHref={(t) => `/ambulance/trips/${t.id}`}
          loading={board.isPending}
          error={board.error?.message}
          emptyMessage="No active trips."
        />
      </Card>
      <Card title="Fleet">
        <DataTable caption="Ambulances" columns={vehicleColumns} rows={board.data?.vehicles} rowKey={(v) => v.id} loading={board.isPending} error={board.error?.message} emptyMessage="No ambulances added yet." />
      </Card>
      {booking && <NewTripDialog onClose={() => setBooking(false)} />}
    </>
  );
}
