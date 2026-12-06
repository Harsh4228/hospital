"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { PatientHeader, PatientPicker, type PickedPatient } from "@/features/patients";
import { useServices } from "@/features/settings";
import { Alert } from "@/shared/components/alert";
import { Button, buttonClass } from "@/shared/components/button";
import { Combobox } from "@/shared/components/combobox";
import { Field, Input, Select, Textarea } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { applyApiErrors } from "@/shared/lib/forms";
import { formatMoney } from "@/shared/lib/format";
import { toast } from "@/shared/lib/toast";
import { useCreateRadiologyOrder } from "../hooks/use-radiology";
import { orderSchema, orderToBody, type OrderFormInput, type OrderFormValues } from "../schemas/radiology-schemas";
import { PRIORITIES, PRIORITY_INFO } from "../types";

function OrderForm({ patient, onChangePatient }: { patient: PickedPatient; onChangePatient: () => void }) {
  const router = useRouter();
  const create = useCreateRadiologyOrder();
  const [serviceSearch, setServiceSearch] = useState("");
  const services = useServices({ page: 1, pageSize: 50, category: "IMAGING", isActive: true, search: serviceSearch.trim() || undefined });
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<OrderFormInput, unknown, OrderFormValues>({
    resolver: zodResolver(orderSchema),
    defaultValues: { source: "WALK_IN", serviceId: "", bodyPart: "", priority: "ROUTINE", clinicalNotes: "" },
  });

  const submit = handleSubmit((values) => {
    setFormError(null);
    create.mutate(orderToBody(values, patient.id), {
      onSuccess: (order) => {
        toast(`Imaging ordered: ${order.accessionNumber}`);
        router.push(`/radiology/orders/${order.id}`);
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["serviceId", "bodyPart", "clinicalNotes"])),
    });
  });

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4 rounded-md border border-border bg-surface p-4 sm:p-6">
      <p className="flex flex-wrap items-center gap-2">
        For <span className="font-semibold">{patient.fullName}</span> <span className="font-mono text-label text-ink-muted">{patient.mrn}</span>
        <Button variant="ghost" size="sm" onClick={onChangePatient}>
          Change patient
        </Button>
      </p>
      {formError && (
        <Alert tone="warning" title="Order not placed">
          {formError}
        </Alert>
      )}
      <Field label="Study" htmlFor="rad-service" required error={errors.serviceId?.message} hint="Imaging services from the price master">
        <Controller
          control={control}
          name="serviceId"
          render={({ field }) => (
            <Combobox
              id="rad-service"
              invalid={!!errors.serviceId}
              loading={services.isPending}
              onSearchChange={setServiceSearch}
              emptyMessage="No imaging service matches. Ask an admin to add it under Services."
              options={(services.data?.data ?? []).map((s) => ({ value: s.id, label: s.name, caption: `${s.code} · ${formatMoney(s.priceMinor)}` }))}
              {...field}
            />
          )}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Patient is" htmlFor="rad-source" hint="Walk-in studies open a draft bill">
          <Select id="rad-source" {...register("source")}>
            <option value="WALK_IN">Walk-in</option>
            <option value="IPD">Admitted</option>
          </Select>
        </Field>
        <Field label="Priority" htmlFor="rad-priority">
          <Select id="rad-priority" {...register("priority")}>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {PRIORITY_INFO[p].label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Body part or side (optional)" htmlFor="rad-body" error={errors.bodyPart?.message}>
          <Input id="rad-body" placeholder="e.g. Left knee" {...register("bodyPart")} />
        </Field>
      </div>
      <Field label="Clinical notes (optional)" htmlFor="rad-notes" hint="What the radiologist should look for" error={errors.clinicalNotes?.message}>
        <Textarea id="rad-notes" rows={3} {...register("clinicalNotes")} />
      </Field>
      <div className="flex justify-end gap-2">
        <Link href="/radiology" className={buttonClass("secondary")}>
          Cancel
        </Link>
        <Button type="submit" disabled={create.isPending}>
          Place order
        </Button>
      </div>
    </form>
  );
}

// A walk-in or inpatient imaging order. OPD studies arrive from the finished visit by themselves.
export function NewRadiologyOrderPage() {
  const [patient, setPatient] = useState<PickedPatient | null>(null);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Order imaging" description="X-ray, CT, MRI or ultrasound for a walk-in or admitted patient" />
      {patient ? (
        <>
          <PatientHeader patientId={patient.id} />
          <OrderForm patient={patient} onChangePatient={() => setPatient(null)} />
        </>
      ) : (
        <PatientPicker title="Who is the study for?" onPick={setPatient} />
      )}
    </div>
  );
}
