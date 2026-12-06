"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DetailList, DetailRow } from "@/shared/components/detail-list";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/skeleton";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDateTime, formatMoney, formatPhone } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useCancelTrip, useCompleteTrip, useCrew, useDispatchTrip, usePickupTrip, useTrip, useUpdateLocation, useVehicles } from "../hooks/use-ambulance";
import { completeSchema, dispatchSchema, dispatchToBody, locationSchema, reasonSchema, type DispatchFormInput, type DispatchFormValues } from "../schemas/ambulance-schemas";
import { TRIP_STATUS, TRIP_TYPE_LABELS, VEHICLE_TYPE_LABELS, type AmbulanceTrip } from "../types";
import { patientLabel } from "./trip-cells";

function FormDialog({ title, description, formId, submitLabel, pending, error, danger, onClose, children }: {
  title: string;
  description?: string;
  formId: string;
  submitLabel: string;
  pending: boolean;
  error: string | null | undefined;
  danger?: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <Dialog
      open
      onClose={onClose}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button type="submit" form={formId} variant={danger ? "danger" : undefined} disabled={pending}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {error && (
          <Alert tone="critical" title="Not saved">
            {error}
          </Alert>
        )}
        {children}
      </div>
    </Dialog>
  );
}

function DispatchDialog({ trip, onClose }: { trip: AmbulanceTrip; onClose: () => void }) {
  const dispatch = useDispatchTrip();
  const vehicles = useVehicles({ page: 1, pageSize: 100, isActive: true });
  const crew = useCrew({ page: 1, pageSize: 100, isActive: true });
  const free = vehicles.data?.data.filter((v) => v.status === "AVAILABLE") ?? [];
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<DispatchFormInput, unknown, DispatchFormValues>({ resolver: zodResolver(dispatchSchema), defaultValues: { vehicleId: "", driverId: "", attendantId: "", odometerStartKm: "" } });
  const submit = handleSubmit((values) =>
    dispatch.mutate(
      { trip, body: dispatchToBody(values) },
      {
        onSuccess: (t) => {
          toast(`${t.vehicle?.registrationNo ?? "Ambulance"} dispatched`);
          onClose();
        },
      },
    ),
  );
  return (
    <FormDialog title={`Dispatch trip ${trip.tripNumber}`} formId="dispatch-form" submitLabel="Dispatch ambulance" pending={dispatch.isPending} error={dispatch.error?.message} onClose={onClose}>
      <form id="dispatch-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Field label="Ambulance" htmlFor="dispatch-vehicle" required error={errors.vehicleId?.message} hint={free.length === 0 ? "No ambulance is free right now" : undefined}>
          <Select id="dispatch-vehicle" invalid={!!errors.vehicleId} {...register("vehicleId")}>
            <option value="">Choose</option>
            {free.map((v) => (
              <option key={v.id} value={v.id}>
                {v.registrationNo} ({VEHICLE_TYPE_LABELS[v.vehicleType]})
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Driver" htmlFor="dispatch-driver" required error={errors.driverId?.message}>
          <Select id="dispatch-driver" invalid={!!errors.driverId} {...register("driverId")}>
            <option value="">Choose</option>
            {crew.data?.data.map((c) => (
              <option key={c.id} value={c.id}>
                {c.fullName}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Attendant (optional)" htmlFor="dispatch-attendant">
          <Select id="dispatch-attendant" {...register("attendantId")}>
            <option value="">None</option>
            {crew.data?.data.map((c) => (
              <option key={c.id} value={c.id}>
                {c.fullName}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Odometer at start, km (optional)" htmlFor="dispatch-odo" error={errors.odometerStartKm?.message} hint="Blank uses the vehicle's last reading">
          <Input id="dispatch-odo" inputMode="numeric" className="font-mono" {...register("odometerStartKm")} />
        </Field>
      </form>
    </FormDialog>
  );
}

function CompleteDialog({ trip, onClose }: { trip: AmbulanceTrip; onClose: () => void }) {
  const complete = useCompleteTrip();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.input<typeof completeSchema>, unknown, z.output<typeof completeSchema>>({ resolver: zodResolver(completeSchema), defaultValues: { odometerEndKm: "" } });
  const submit = handleSubmit(({ odometerEndKm }) =>
    complete.mutate(
      { trip, odometerEndKm },
      {
        onSuccess: () => {
          toast(`Trip ${trip.tripNumber} completed`);
          onClose();
        },
      },
    ),
  );
  const billed = trip.patient && trip.chargeMinor > 0;
  return (
    <FormDialog
      title={`Complete trip ${trip.tripNumber}`}
      description={billed ? `${formatMoney(trip.chargeMinor)} goes to ${trip.patient!.fullName}'s bill.` : "The ambulance becomes available again."}
      formId="complete-form"
      submitLabel="Complete trip"
      pending={complete.isPending}
      error={complete.error?.message}
      onClose={onClose}
    >
      <form id="complete-form" onSubmit={submit} noValidate>
        <Field label="Odometer at end, km" htmlFor="complete-odo" required error={errors.odometerEndKm?.message} hint={trip.odometerStartKm !== null ? `Start was ${trip.odometerStartKm} km` : undefined}>
          <Input id="complete-odo" inputMode="numeric" className="font-mono" invalid={!!errors.odometerEndKm} {...register("odometerEndKm")} />
        </Field>
      </form>
    </FormDialog>
  );
}

function CancelDialog({ trip, onClose }: { trip: AmbulanceTrip; onClose: () => void }) {
  const cancel = useCancelTrip();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.input<typeof reasonSchema>, unknown, z.output<typeof reasonSchema>>({ resolver: zodResolver(reasonSchema), defaultValues: { reason: "" } });
  const submit = handleSubmit(({ reason }) =>
    cancel.mutate(
      { trip, reason },
      {
        onSuccess: () => {
          toast(`Trip ${trip.tripNumber} cancelled`);
          onClose();
        },
      },
    ),
  );
  return (
    <FormDialog title={`Cancel trip ${trip.tripNumber}?`} formId="cancel-trip-form" submitLabel="Cancel trip" danger pending={cancel.isPending} error={cancel.error?.message} onClose={onClose}>
      <form id="cancel-trip-form" onSubmit={submit} noValidate>
        <Field label="Reason" htmlFor="cancel-trip-reason" required error={errors.reason?.message}>
          <Input id="cancel-trip-reason" invalid={!!errors.reason} {...register("reason")} />
        </Field>
      </form>
    </FormDialog>
  );
}

function LocationDialog({ trip, onClose }: { trip: AmbulanceTrip; onClose: () => void }) {
  const update = useUpdateLocation();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.input<typeof locationSchema>, unknown, z.output<typeof locationSchema>>({ resolver: zodResolver(locationSchema), defaultValues: { location: trip.lastKnownLocation ?? "" } });
  const submit = handleSubmit(({ location }) => update.mutate({ trip, location }, { onSuccess: onClose }));
  return (
    <FormDialog title="Update location" description="Where the crew says they are." formId="location-form" submitLabel="Save location" pending={update.isPending} error={update.error?.message} onClose={onClose}>
      <form id="location-form" onSubmit={submit} noValidate>
        <Field label="Last known location" htmlFor="trip-location" required error={errors.location?.message}>
          <Input id="trip-location" invalid={!!errors.location} {...register("location")} />
        </Field>
      </form>
    </FormDialog>
  );
}

type Action = "dispatch" | "complete" | "cancel" | "location";

export function AmbulanceTripDetailPage({ tripId }: { tripId: string }) {
  const { hospital } = useSessionInfo();
  const query = useTrip(tripId);
  const pickup = usePickupTrip();
  const canManage = usePermission("ambulance.manage");
  const [action, setAction] = useState<Action | null>(null);

  if (query.isPending) return <PageSkeleton />;
  if (query.error) return <Alert tone="critical" title="Trip not loaded">{query.error.message}</Alert>;
  const t = query.data;
  const onRoad = t.status === "DISPATCHED" || t.status === "PATIENT_PICKED";
  const time = (iso: string | null) => <span className="font-mono">{formatDateTime(iso, hospital.timezone)}</span>;

  return (
    <>
      <PageHeader
        title={`Ambulance trip ${t.tripNumber}`}
        description={`${TRIP_TYPE_LABELS[t.tripType]} for ${patientLabel(t)}`}
        actions={
          canManage && (
            <>
              {t.status === "REQUESTED" && <Button onClick={() => setAction("dispatch")}>Dispatch ambulance</Button>}
              {t.status === "DISPATCHED" && (
                <Button disabled={pickup.isPending} onClick={() => pickup.mutate(t, { onSuccess: () => toast("Patient picked up") })}>
                  Record pickup
                </Button>
              )}
              {onRoad && <Button onClick={() => setAction("complete")}>Complete trip</Button>}
              {onRoad && (
                <Button variant="secondary" onClick={() => setAction("location")}>
                  Update location
                </Button>
              )}
              {(t.status === "REQUESTED" || onRoad) && (
                <Button variant="ghost" onClick={() => setAction("cancel")}>
                  Cancel trip
                </Button>
              )}
            </>
          )
        }
      />
      {pickup.error && (
        <Alert tone="critical" title="Pickup not recorded">
          {pickup.error.message}
        </Alert>
      )}
      <Card title="Trip">
        <DetailList>
          <DetailRow label="Status">
            <StatusPill tone={TRIP_STATUS[t.status].tone}>{TRIP_STATUS[t.status].label}</StatusPill>
          </DetailRow>
          <DetailRow label="Caller">
            {t.callerName} <span className="font-mono">{formatPhone(t.callerPhone)}</span>
          </DetailRow>
          <DetailRow label="Patient">{t.patient ? `${t.patient.fullName} (${t.patient.mrn})` : patientLabel(t)}</DetailRow>
          <DetailRow label="Pickup">{t.pickupAddress}</DetailRow>
          <DetailRow label="Drop">{t.dropToHospital ? "This hospital" : t.dropAddress}</DetailRow>
          <DetailRow label="Ambulance">{t.vehicle ? `${t.vehicle.registrationNo} (${VEHICLE_TYPE_LABELS[t.vehicle.vehicleType]})` : "Not assigned"}</DetailRow>
          <DetailRow label="Driver">{t.driver ? `${t.driver.fullName}, ${formatPhone(t.driver.phone)}` : null}</DetailRow>
          <DetailRow label="Attendant">{t.attendant?.fullName ?? null}</DetailRow>
          <DetailRow label="Charge">
            <span className="font-mono">{formatMoney(t.chargeMinor)}</span>
          </DetailRow>
          <DetailRow label="Odometer">{t.odometerStartKm !== null ? `${t.odometerStartKm} to ${t.odometerEndKm ?? "…"} km${t.distanceKm !== null ? ` (${t.distanceKm} km)` : ""}` : null}</DetailRow>
          <DetailRow label="Last known location">{t.lastKnownLocation ? <>{t.lastKnownLocation} at {time(t.locationUpdatedAt)}</> : null}</DetailRow>
          <DetailRow label="Note">{t.note}</DetailRow>
          {t.cancelReason && <DetailRow label="Cancelled because">{t.cancelReason}</DetailRow>}
        </DetailList>
      </Card>
      <Card title="Timeline">
        <ol aria-label="Trip timeline" className="flex flex-col divide-y divide-border">
          {(
            [
              ["Booked", t.requestedAt],
              ["Dispatched", t.dispatchedAt],
              ["Patient picked up", t.pickedAt],
              ["Completed", t.completedAt],
              ["Cancelled", t.cancelledAt],
            ] as const
          )
            .filter(([, at]) => at)
            .map(([label, at]) => (
              <li key={label} className="flex justify-between gap-2 py-2">
                <span>{label}</span>
                {time(at)}
              </li>
            ))}
        </ol>
      </Card>
      {action === "dispatch" && <DispatchDialog trip={t} onClose={() => setAction(null)} />}
      {action === "complete" && <CompleteDialog trip={t} onClose={() => setAction(null)} />}
      {action === "cancel" && <CancelDialog trip={t} onClose={() => setAction(null)} />}
      {action === "location" && <LocationDialog trip={t} onClose={() => setAction(null)} />}
    </>
  );
}
