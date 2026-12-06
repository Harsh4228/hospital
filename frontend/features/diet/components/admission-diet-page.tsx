"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import type { ReactNode } from "react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { Dialog } from "@/shared/components/dialog";
import { Checkbox, Field, Input, Select, Textarea } from "@/shared/components/field";
import { DateTimePicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/skeleton";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { applyApiErrors } from "@/shared/lib/forms";
import { formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useAdmissionDiet, useCreateDietOrder, useDietTypes, useStopDietOrder } from "../hooks/use-diet";
import { dietOrderSchema, dietOrderToBody, stopReasonSchema, type DietOrderFormInput, type DietOrderFormValues } from "../schemas/diet-schemas";
import { DIET_MEALS, DIET_TEXTURES, MEAL_LABELS, TEXTURE_LABELS, type DietOrder } from "../types";

function OrderForm({ admissionId, hasActive }: { admissionId: string; hasActive: boolean }) {
  const types = useDietTypes({ page: 1, pageSize: 100 });
  const create = useCreateDietOrder(admissionId);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<DietOrderFormInput, unknown, DietOrderFormValues>({
    resolver: zodResolver(dietOrderSchema),
    defaultValues: { dietTypeId: "", texture: "NORMAL", restrictions: "", meals: ["BREAKFAST", "LUNCH", "SNACKS", "DINNER"], startAt: "", endAt: "", notes: "" },
  });
  const submit = handleSubmit((values) => {
    setFormError(null);
    create.mutate(dietOrderToBody(values), {
      onSuccess: (o) => {
        toast(`${o.dietType.name} diet ordered`);
        reset();
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["dietTypeId", "restrictions", "startAt", "endAt", "notes"])),
    });
  });
  return (
    <Card title="Order a diet" description={hasActive ? "The new order replaces the current one." : "Untick every meal for nil by mouth."}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Diet not ordered">
            {formError}
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Diet"
            htmlFor="diet-order-type"
            required
            error={errors.dietTypeId?.message ?? (types.error ? "The diet types could not load. Reload the page." : undefined)}
            hint={types.data?.data.length === 0 ? "No diet type in use yet. Add one under Diet types." : undefined}
          >
            <Select id="diet-order-type" invalid={!!errors.dietTypeId} disabled={types.isPending} {...register("dietTypeId")}>
              <option value="">{types.isPending ? "Loading diets…" : "Choose"}</option>
              {types.data?.data.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Texture" htmlFor="diet-order-texture">
            <Select id="diet-order-texture" {...register("texture")}>
              {DIET_TEXTURES.map((t) => (
                <option key={t} value={t}>
                  {TEXTURE_LABELS[t]}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <fieldset className="flex flex-wrap gap-4">
          <legend className="mb-1 text-label font-medium">Meals</legend>
          {DIET_MEALS.map((m) => (
            <Checkbox key={m} id={`diet-meal-${m}`} label={MEAL_LABELS[m]} value={m} {...register("meals")} />
          ))}
        </fieldset>
        <Field label="Restrictions (optional)" htmlFor="diet-order-restrictions" hint="e.g. Low salt, 1 L fluid a day" error={errors.restrictions?.message}>
          <Input id="diet-order-restrictions" {...register("restrictions")} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Start (optional)" htmlFor="diet-order-start" hint="Now if blank" error={errors.startAt?.message}>
            <DateTimePicker id="diet-order-start" className="font-mono" {...register("startAt")} />
          </Field>
          <Field label="End (optional)" htmlFor="diet-order-end" error={errors.endAt?.message}>
            <DateTimePicker id="diet-order-end" className="font-mono" invalid={!!errors.endAt} {...register("endAt")} />
          </Field>
        </div>
        <Field label="Notes for the kitchen (optional)" htmlFor="diet-order-notes">
          <Textarea id="diet-order-notes" rows={2} {...register("notes")} />
        </Field>
        <div>
          <Button type="submit" disabled={create.isPending}>
            Order diet
          </Button>
        </div>
      </form>
    </Card>
  );
}

function StopOrderDialog({ order, onClose }: { order: DietOrder; onClose: () => void }) {
  const stop = useStopDietOrder(order.admissionId);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.input<typeof stopReasonSchema>, unknown, z.output<typeof stopReasonSchema>>({ resolver: zodResolver(stopReasonSchema), defaultValues: { reason: "" } });
  const submit = handleSubmit(({ reason }) =>
    stop.mutate(
      { id: order.id, version: order.version, reason },
      {
        onSuccess: () => {
          toast("Diet order stopped");
          onClose();
        },
      },
    ),
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Stop ${order.dietType.name} diet?`}
      description="The kitchen stops sending meals at once."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Keep the order
          </Button>
          <Button variant="danger" type="submit" form="stop-diet-form" disabled={stop.isPending}>
            Stop diet
          </Button>
        </>
      }
    >
      <form id="stop-diet-form" onSubmit={submit} noValidate className="flex flex-col gap-3">
        {stop.error && (
          <Alert tone="critical" title="Not stopped">
            {stop.error.message}
          </Alert>
        )}
        <Field label="Reason" htmlFor="stop-diet-reason" required error={errors.reason?.message}>
          <Input id="stop-diet-reason" invalid={!!errors.reason} {...register("reason")} />
        </Field>
      </form>
    </Dialog>
  );
}

function statusPill(o: DietOrder) {
  if (o.inForce) return <StatusPill tone="success">In force</StatusPill>;
  if (o.status === "ACTIVE") return <StatusPill tone="neutral">Ended at discharge</StatusPill>;
  return <StatusPill tone="neutral">{o.status === "SUPERSEDED" ? "Replaced" : "Stopped"}</StatusPill>;
}

// The diet orders of one admission. `banner` is the patients feature's PatientBanner.
export function AdmissionDietPage({ admissionId, banner }: { admissionId: string; banner?: ReactNode }) {
  const { hospital } = useSessionInfo();
  const diet = useAdmissionDiet(admissionId);
  const canOrder = usePermission("diet.orders.manage");
  const [stopping, setStopping] = useState<DietOrder | null>(null);

  if (diet.isPending) return <PageSkeleton variant="patient" />;
  if (diet.error) return <Alert tone="critical" title="Diet orders could not load">{diet.error.message}</Alert>;
  const { admission, allergies, orders } = diet.data;
  const admitted = admission.status === "ADMITTED";

  return (
    <div className="flex flex-col gap-4">
      {banner}
      <PageHeader title="Diet" description={`Admission ${admission.admissionNumber}, ${admission.wardName} bed ${admission.bedCode}`} />
      <Alert tone={allergies.length > 0 ? "critical" : "info"} title={allergies.length > 0 ? "Allergies" : "No allergies recorded"}>
        {allergies.length > 0 ? allergies.join(", ") : "Check with the patient before serving."}
      </Alert>
      {!admitted && (
        <Alert tone="info" title="Discharged">
          This patient has been discharged. Diet orders have ended.
        </Alert>
      )}
      {admitted && canOrder && <OrderForm admissionId={admissionId} hasActive={orders.some((o) => o.inForce)} />}
      <Card title="Diet orders">
        {orders.length === 0 ? (
          <p className="text-ink-muted">No diet ordered yet.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {orders.map((o) => (
              <li key={o.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="flex flex-col gap-1">
                  <span className="flex flex-wrap items-center gap-2 font-medium">
                    {o.dietType.name}, {TEXTURE_LABELS[o.texture].toLowerCase()} {statusPill(o)}
                  </span>
                  <span className="text-label">{o.meals.length > 0 ? o.meals.map((m) => MEAL_LABELS[m]).join(", ") : "Nil by mouth"}</span>
                  {o.restrictions && <span className="text-label">Restrictions: {o.restrictions}</span>}
                  {o.notes && <span className="text-label text-ink-muted">{o.notes}</span>}
                  <span className="font-mono text-caption text-ink-muted">
                    {formatDateTime(o.startAt, hospital.timezone)} to {o.endAt ? formatDateTime(o.endAt, hospital.timezone) : "discharge"}, by {o.orderedBy.name ?? "staff"}
                  </span>
                  {o.endReason && <span className="text-caption text-ink-muted">Ended: {o.endReason}</span>}
                </div>
                {o.inForce && canOrder && (
                  <Button size="sm" variant="secondary" onClick={() => setStopping(o)}>
                    Stop diet
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
      {stopping && <StopOrderDialog order={stopping} onClose={() => setStopping(null)} />}
    </div>
  );
}
