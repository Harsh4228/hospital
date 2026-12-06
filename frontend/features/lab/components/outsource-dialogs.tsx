"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm } from "react-hook-form";
import type { z } from "zod";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Dialog } from "@/shared/components/dialog";
import { Checkbox, Field, Input } from "@/shared/components/field";
import { DateTimePicker } from "@/shared/components/date-picker";
import { applyApiErrors } from "@/shared/lib/forms";
import { toast } from "@/shared/lib/toast";
import { useOutsourceTests, useReceiveOutsourced } from "../hooks/use-lab";
import {
  outsourceSchema,
  receiveOutsourcedSchema,
  type OutsourceForm,
  type ReceiveOutsourcedForm,
} from "../schemas/lab-schemas";
import type { LabOrderDetail } from "../types";

type ItemChoice = { id: string; testName: string };

function ItemPicker({ items, value, onChange, idPrefix }: { items: ItemChoice[]; value: string[]; onChange: (ids: string[]) => void; idPrefix: string }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-label font-medium text-ink">Tests *</legend>
      {items.map((item) => (
        <Checkbox
          key={item.id}
          id={`${idPrefix}-${item.id}`}
          label={item.testName}
          checked={value.includes(item.id)}
          onChange={(e) => onChange(e.target.checked ? [...value, item.id] : value.filter((id) => id !== item.id))}
        />
      ))}
    </fieldset>
  );
}

// Tests that can go to an outside lab: sample collected, no result yet, not already sent.
export function outsourceCandidates(order: LabOrderDetail): ItemChoice[] {
  return order.items.filter((i) => i.status === "COLLECTED" && i.sampleId && !i.outsource).map((i) => ({ id: i.id, testName: i.testName }));
}

export function awaitingOutsideReport(order: LabOrderDetail): ItemChoice[] {
  return order.items.filter((i) => i.outsource && !i.outsource.receivedAt && i.status !== "CANCELLED").map((i) => ({ id: i.id, testName: i.testName }));
}

export function OutsourceDialog({ order, open, onClose }: { order: LabOrderDetail; open: boolean; onClose: () => void }) {
  const mutation = useOutsourceTests();
  const candidates = outsourceCandidates(order);
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<z.input<typeof outsourceSchema>, unknown, OutsourceForm>({
    resolver: zodResolver(outsourceSchema),
    defaultValues: { orderItemIds: candidates.length === 1 ? [candidates[0]!.id] : [], labName: "", sentAt: "", expectedAt: "", reference: "" },
  });

  const onSubmit = handleSubmit((body) => {
    mutation.mutate(
      { id: order.id, version: order.version, body },
      {
        onSuccess: () => {
          onClose();
          toast("Marked as sent to the outside lab");
        },
        onError: (error) => applyApiErrors(error, setError, ["labName", "expectedAt", "reference", "orderItemIds"]),
      },
    );
  });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Send tests to an outside lab"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="outsource-form" disabled={mutation.isPending}>
            {mutation.isPending ? "Saving…" : "Mark as sent"}
          </Button>
        </>
      }
    >
      <form id="outsource-form" onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {mutation.error && (
          <Alert tone="critical" title="Not saved">
            {mutation.error.message}
          </Alert>
        )}
        <Controller
          control={control}
          name="orderItemIds"
          render={({ field }) => <ItemPicker items={candidates} value={field.value ?? []} onChange={field.onChange} idPrefix="out" />}
        />
        {errors.orderItemIds?.message && <p className="text-caption text-critical">{errors.orderItemIds.message}</p>}
        <Field label="Outside lab" htmlFor="out-lab" required error={errors.labName?.message}>
          <Input id="out-lab" invalid={!!errors.labName} {...register("labName")} />
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Sent at" htmlFor="out-sent" hint="Leave empty for now" error={errors.sentAt?.message}>
            <DateTimePicker id="out-sent" className="font-mono" {...register("sentAt")} />
          </Field>
          <Field label="Report expected by" htmlFor="out-expected" error={errors.expectedAt?.message}>
            <DateTimePicker id="out-expected" className="font-mono" invalid={!!errors.expectedAt} {...register("expectedAt")} />
          </Field>
        </div>
        <Field label="Their reference (optional)" htmlFor="out-ref" error={errors.reference?.message}>
          <Input id="out-ref" className="font-mono" {...register("reference")} />
        </Field>
      </form>
    </Dialog>
  );
}

export function ReceiveOutsourcedDialog({ order, open, onClose }: { order: LabOrderDetail; open: boolean; onClose: () => void }) {
  const mutation = useReceiveOutsourced();
  const waiting = awaitingOutsideReport(order);
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<z.input<typeof receiveOutsourcedSchema>, unknown, ReceiveOutsourcedForm>({
    resolver: zodResolver(receiveOutsourcedSchema),
    defaultValues: { orderItemIds: waiting.map((w) => w.id), receivedAt: "" },
  });

  const onSubmit = handleSubmit((body) => {
    mutation.mutate(
      { id: order.id, version: order.version, body },
      {
        onSuccess: () => {
          onClose();
          toast("Outside lab report received");
        },
      },
    );
  });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Record outside lab report"
      description="Results can be entered once the report is received."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="receive-form" disabled={mutation.isPending}>
            {mutation.isPending ? "Saving…" : "Record as received"}
          </Button>
        </>
      }
    >
      <form id="receive-form" onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {mutation.error && (
          <Alert tone="critical" title="Not saved">
            {mutation.error.message}
          </Alert>
        )}
        <Controller
          control={control}
          name="orderItemIds"
          render={({ field }) => <ItemPicker items={waiting} value={field.value ?? []} onChange={field.onChange} idPrefix="recv" />}
        />
        {errors.orderItemIds?.message && <p className="text-caption text-critical">{errors.orderItemIds.message}</p>}
        <Field label="Received at" htmlFor="recv-at" hint="Leave empty for now" error={errors.receivedAt?.message}>
          <DateTimePicker id="recv-at" className="font-mono" {...register("receivedAt")} />
        </Field>
      </form>
    </Dialog>
  );
}
