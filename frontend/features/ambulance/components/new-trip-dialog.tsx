"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { PatientPicker, type PickedPatient } from "@/features/patients";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input, Select } from "@/shared/components/field";
import { applyApiErrors } from "@/shared/lib/forms";
import { toast } from "@/shared/lib/toast";
import { useCreateTrip } from "../hooks/use-ambulance";
import { tripSchema, tripToBody, type TripFormInput, type TripFormValues } from "../schemas/ambulance-schemas";
import { TRIP_TYPE_LABELS, TRIP_TYPES } from "../types";

export function NewTripDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const create = useCreateTrip();
  const [patient, setPatient] = useState<PickedPatient | null>(null);
  const [picking, setPicking] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors },
  } = useForm<TripFormInput, unknown, TripFormValues>({
    resolver: zodResolver(tripSchema),
    defaultValues: { tripType: "EMERGENCY_PICKUP", callerName: "", callerPhone: "", pickupAddress: "", dropTo: "HOSPITAL", dropAddress: "", patientName: "", charge: "", note: "" },
  });
  const dropTo = useWatch({ control, name: "dropTo" });

  const submit = handleSubmit((values) => {
    setFormError(null);
    create.mutate(tripToBody(values, patient?.id ?? null), {
      onSuccess: (t) => {
        toast(`Trip ${t.tripNumber} booked`);
        onClose();
        router.push(`/ambulance/trips/${t.id}`);
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["tripType", "callerName", "callerPhone", "pickupAddress", "dropAddress", "patientName", "note"])),
    });
  });

  return (
    <Dialog
      open
      onClose={onClose}
      title="Book ambulance"
      description="Take the caller's details first. Dispatch a vehicle from the trip once it is booked."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="trip-form" disabled={create.isPending}>
            Book trip
          </Button>
        </>
      }
    >
      <form id="trip-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Trip not booked">
            {formError}
          </Alert>
        )}
        <Field label="Trip type" htmlFor="trip-type">
          <Select id="trip-type" {...register("tripType")}>
            {TRIP_TYPES.map((t) => (
              <option key={t} value={t}>
                {TRIP_TYPE_LABELS[t]}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Caller name" htmlFor="trip-caller" required error={errors.callerName?.message}>
            <Input id="trip-caller" invalid={!!errors.callerName} {...register("callerName")} />
          </Field>
          <Field label="Caller phone" htmlFor="trip-phone" required error={errors.callerPhone?.message}>
            <Input id="trip-phone" inputMode="tel" className="font-mono" invalid={!!errors.callerPhone} {...register("callerPhone")} />
          </Field>
        </div>
        <Field label="Pickup address" htmlFor="trip-pickup" required error={errors.pickupAddress?.message}>
          <Input id="trip-pickup" invalid={!!errors.pickupAddress} {...register("pickupAddress")} />
        </Field>
        <Field label="Drop" htmlFor="trip-drop">
          <Select id="trip-drop" {...register("dropTo")}>
            <option value="HOSPITAL">This hospital</option>
            <option value="ADDRESS">Another address</option>
          </Select>
        </Field>
        {dropTo === "ADDRESS" && (
          <Field label="Drop address" htmlFor="trip-drop-address" required error={errors.dropAddress?.message}>
            <Input id="trip-drop-address" invalid={!!errors.dropAddress} {...register("dropAddress")} />
          </Field>
        )}
        {patient ? (
          <p className="flex flex-wrap items-center gap-2">
            Patient <span className="font-semibold">{patient.fullName}</span> <span className="font-mono text-label text-ink-muted">{patient.mrn}</span>
            <Button variant="ghost" size="sm" onClick={() => setPatient(null)}>
              Remove patient
            </Button>
          </p>
        ) : picking ? (
          <PatientPicker
            title="Registered patient"
            onPick={(p) => {
              setPatient(p);
              setPicking(false);
            }}
          />
        ) : (
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Patient name (if not registered)" htmlFor="trip-patient-name" error={errors.patientName?.message}>
              <Input id="trip-patient-name" {...register("patientName")} />
            </Field>
            <Button variant="secondary" onClick={() => setPicking(true)}>
              Find registered patient
            </Button>
          </div>
        )}
        <Field label="Charge in rupees (optional)" htmlFor="trip-charge" error={errors.charge?.message} hint="Billed to a registered patient when the trip completes">
          <Input id="trip-charge" inputMode="decimal" className="font-mono" invalid={!!errors.charge} {...register("charge")} />
        </Field>
        <Field label="Note (optional)" htmlFor="trip-note">
          <Input id="trip-note" {...register("note")} />
        </Field>
      </form>
    </Dialog>
  );
}
