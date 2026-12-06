"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input, Select } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDay, formatPhone } from "@/shared/lib/format";
import { toast } from "@/shared/lib/toast";
import { useCreateCrew, useCreateVehicle, useCrew, useSetVehicleStatus, useVehicles } from "../hooks/use-ambulance";
import { crewSchema, crewToBody, vehicleSchema, vehicleToBody, type CrewFormInput, type CrewFormValues, type VehicleFormInput, type VehicleFormValues } from "../schemas/ambulance-schemas";
import { CREW_ROLE_LABELS, CREW_ROLES, VEHICLE_STATUS, VEHICLE_TYPE_LABELS, VEHICLE_TYPES, type AmbulanceCrew, type AmbulanceVehicle } from "../types";

function VehicleDialog({ onClose }: { onClose: () => void }) {
  const create = useCreateVehicle();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<VehicleFormInput, unknown, VehicleFormValues>({
    resolver: zodResolver(vehicleSchema),
    defaultValues: { registrationNo: "", vehicleType: "BLS", fitnessExpiresOn: "", insuranceExpiresOn: "", note: "" },
  });
  const submit = handleSubmit((values) =>
    create.mutate(vehicleToBody(values), {
      onSuccess: (v) => {
        toast(`${v.registrationNo} added`);
        onClose();
      },
    }),
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title="Add ambulance"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="vehicle-form" disabled={create.isPending}>
            Add ambulance
          </Button>
        </>
      }
    >
      <form id="vehicle-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {create.error && (
          <Alert tone="critical" title="Not added">
            {create.error.message}
          </Alert>
        )}
        <Field label="Registration number" htmlFor="veh-reg" required error={errors.registrationNo?.message}>
          <Input id="veh-reg" className="font-mono" invalid={!!errors.registrationNo} {...register("registrationNo")} />
        </Field>
        <Field label="Type" htmlFor="veh-type">
          <Select id="veh-type" {...register("vehicleType")}>
            {VEHICLE_TYPES.map((t) => (
              <option key={t} value={t}>
                {VEHICLE_TYPE_LABELS[t]}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Fitness valid until" htmlFor="veh-fitness" error={errors.fitnessExpiresOn?.message}>
            <DatePicker id="veh-fitness" {...register("fitnessExpiresOn")} />
          </Field>
          <Field label="Insurance valid until" htmlFor="veh-insurance" error={errors.insuranceExpiresOn?.message}>
            <DatePicker id="veh-insurance" {...register("insuranceExpiresOn")} />
          </Field>
        </div>
        <Field label="Note (optional)" htmlFor="veh-note">
          <Input id="veh-note" {...register("note")} />
        </Field>
      </form>
    </Dialog>
  );
}

function CrewDialog({ onClose }: { onClose: () => void }) {
  const create = useCreateCrew();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<CrewFormInput, unknown, CrewFormValues>({ resolver: zodResolver(crewSchema), defaultValues: { fullName: "", phone: "", role: "DRIVER" } });
  const submit = handleSubmit((values) =>
    create.mutate(crewToBody(values), {
      onSuccess: (c) => {
        toast(`${c.fullName} added to the crew`);
        onClose();
      },
    }),
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title="Add crew member"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="crew-form" disabled={create.isPending}>
            Add crew member
          </Button>
        </>
      }
    >
      <form id="crew-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {create.error && (
          <Alert tone="critical" title="Not added">
            {create.error.message}
          </Alert>
        )}
        <Field label="Name" htmlFor="crew-name" required error={errors.fullName?.message}>
          <Input id="crew-name" invalid={!!errors.fullName} {...register("fullName")} />
        </Field>
        <Field label="Phone" htmlFor="crew-phone" required error={errors.phone?.message}>
          <Input id="crew-phone" inputMode="tel" className="font-mono" invalid={!!errors.phone} {...register("phone")} />
        </Field>
        <Field label="Role" htmlFor="crew-role">
          <Select id="crew-role" {...register("role")}>
            {CREW_ROLES.map((r) => (
              <option key={r} value={r}>
                {CREW_ROLE_LABELS[r]}
              </option>
            ))}
          </Select>
        </Field>
      </form>
    </Dialog>
  );
}

export function AmbulanceFleetPage() {
  const canManage = usePermission("ambulance.fleet.manage");
  const [vehiclePage, setVehiclePage] = useState(1);
  const [crewPage, setCrewPage] = useState(1);
  const vehicles = useVehicles({ page: vehiclePage, pageSize: 25 });
  const crew = useCrew({ page: crewPage, pageSize: 25 });
  const setStatus = useSetVehicleStatus();
  const [adding, setAdding] = useState<"vehicle" | "crew" | null>(null);

  const vehicleColumns: Column<AmbulanceVehicle>[] = [
    { key: "reg", header: "Registration", cell: (v) => <span className="font-mono">{v.registrationNo}</span> },
    { key: "type", header: "Type", cell: (v) => VEHICLE_TYPE_LABELS[v.vehicleType] },
    { key: "fitness", header: "Fitness until", cell: (v) => formatDay(v.fitnessExpiresOn) },
    { key: "insurance", header: "Insurance until", cell: (v) => formatDay(v.insuranceExpiresOn) },
    { key: "odo", header: "Odometer", numeric: true, cell: (v) => (v.odometerKm !== null ? `${v.odometerKm} km` : "—") },
    { key: "status", header: "Status", cell: (v) => (v.isActive ? <StatusPill tone={VEHICLE_STATUS[v.status].tone}>{VEHICLE_STATUS[v.status].label}</StatusPill> : <StatusPill tone="neutral">Retired</StatusPill>) },
  ];
  const crewColumns: Column<AmbulanceCrew>[] = [
    { key: "name", header: "Name", cell: (c) => c.fullName },
    { key: "role", header: "Role", cell: (c) => CREW_ROLE_LABELS[c.role] },
    { key: "phone", header: "Phone", cell: (c) => <span className="font-mono">{formatPhone(c.phone)}</span> },
    { key: "active", header: "Status", cell: (c) => <StatusPill tone={c.isActive ? "success" : "neutral"}>{c.isActive ? "Active" : "Inactive"}</StatusPill> },
  ];

  return (
    <>
      <PageHeader title="Ambulance fleet" description="Vehicles with their fitness and insurance, and the drivers and crew." />
      {setStatus.error && (
        <Alert tone="critical" title="Status not changed">
          {setStatus.error.message}
        </Alert>
      )}
      <Card
        title="Vehicles"
        action={
          canManage && (
            <Button size="sm" onClick={() => setAdding("vehicle")}>
              <Plus size={16} aria-hidden /> Add ambulance
            </Button>
          )
        }
      >
        <DataTable
          caption="Vehicles"
          columns={vehicleColumns}
          rows={vehicles.data?.data}
          rowKey={(v) => v.id}
          loading={vehicles.isPending}
          busy={vehicles.isPlaceholderData}
          error={vehicles.error?.message}
          emptyMessage="No ambulances added yet."
          actions={
            canManage
              ? (v) =>
                  v.isActive && v.status !== "ON_TRIP" ? (
                    <Button size="sm" variant="ghost" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ vehicle: v, status: v.status === "AVAILABLE" ? "MAINTENANCE" : "AVAILABLE" })}>
                      {v.status === "AVAILABLE" ? "Send to maintenance" : "Mark available"}
                    </Button>
                  ) : null
              : undefined
          }
          pagination={vehicles.data && { ...vehicles.data.meta, onPageChange: setVehiclePage }}
        />
      </Card>
      <Card
        title="Drivers and crew"
        action={
          canManage && (
            <Button size="sm" onClick={() => setAdding("crew")}>
              <Plus size={16} aria-hidden /> Add crew member
            </Button>
          )
        }
      >
        <DataTable
          caption="Crew"
          columns={crewColumns}
          rows={crew.data?.data}
          rowKey={(c) => c.id}
          loading={crew.isPending}
          busy={crew.isPlaceholderData}
          error={crew.error?.message}
          emptyMessage="No crew added yet."
          pagination={crew.data && { ...crew.data.meta, onPageChange: setCrewPage }}
        />
      </Card>
      {adding === "vehicle" && <VehicleDialog onClose={() => setAdding(null)} />}
      {adding === "crew" && <CrewDialog onClose={() => setAdding(null)} />}
    </>
  );
}
