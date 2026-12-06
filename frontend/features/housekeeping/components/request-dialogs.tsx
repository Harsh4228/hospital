"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useBeds } from "@/features/beds";
import { useStaffList } from "@/features/staff";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Dialog } from "@/shared/components/dialog";
import { Checkbox, Field, Input, Select } from "@/shared/components/field";
import { applyApiErrors } from "@/shared/lib/forms";
import { toast } from "@/shared/lib/toast";
import { useCreateCleaningRequest, useMoveCleaningRequest } from "../hooks/use-housekeeping";
import { reasonSchema, requestSchema, requestToBody, type RequestFormInput, type RequestFormValues } from "../schemas/housekeeping-schemas";
import { CLEANING_TYPE_LABELS, CLEANING_TYPES, PRIORITIES, PRIORITY, type HousekeepingRequest } from "../types";

const where = (r: HousekeepingRequest) => (r.bed ? `bed ${r.bed.code}` : r.area);

export function NewRequestDialog({ onClose }: { onClose: () => void }) {
  const create = useCreateCleaningRequest();
  const beds = useBeds();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    control,
    setError,
    formState: { errors },
  } = useForm<RequestFormInput, unknown, RequestFormValues>({
    resolver: zodResolver(requestSchema),
    defaultValues: { where: "bed", bedId: "", area: "", cleaningType: "ROUTINE", priority: "ROUTINE", note: "" },
  });
  const place = useWatch({ control, name: "where" });
  const submit = handleSubmit((values) => {
    setFormError(null);
    create.mutate(requestToBody(values), {
      onSuccess: () => {
        toast("Cleaning requested");
        onClose();
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["bedId", "area", "cleaningType", "priority", "note"])),
    });
  });
  return (
    <Dialog
      open
      onClose={onClose}
      title="Request cleaning"
      description="Housekeeping sees it on their board at once."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="hk-request-form" disabled={create.isPending}>
            Send request
          </Button>
        </>
      }
    >
      <form id="hk-request-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Request not sent">
            {formError}
          </Alert>
        )}
        <Field label="Where" htmlFor="hk-where">
          <Select id="hk-where" {...register("where")}>
            <option value="bed">A bed</option>
            <option value="area">Another area</option>
          </Select>
        </Field>
        {place === "bed" ? (
          <Field label="Bed" htmlFor="hk-bed" required error={errors.bedId?.message}>
            <Select id="hk-bed" invalid={!!errors.bedId} {...register("bedId")}>
              <option value="">Choose</option>
              {beds.data?.data.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} ({b.wardName})
                </option>
              ))}
            </Select>
          </Field>
        ) : (
          <Field label="Area" htmlFor="hk-area" required error={errors.area?.message} hint="e.g. OPD corridor, Lift 2">
            <Input id="hk-area" invalid={!!errors.area} {...register("area")} />
          </Field>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Type of cleaning" htmlFor="hk-type">
            <Select id="hk-type" {...register("cleaningType")}>
              {CLEANING_TYPES.map((t) => (
                <option key={t} value={t}>
                  {CLEANING_TYPE_LABELS[t]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Priority" htmlFor="hk-priority">
            <Select id="hk-priority" {...register("priority")}>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {PRIORITY[p].label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Note (optional)" htmlFor="hk-note" error={errors.note?.message}>
          <Input id="hk-note" {...register("note")} />
        </Field>
      </form>
    </Dialog>
  );
}

export function AssignDialog({ request, onClose }: { request: HousekeepingRequest; onClose: () => void }) {
  const move = useMoveCleaningRequest();
  const staff = useStaffList({ page: 1, pageSize: 100, isActive: true, sort: "fullName" });
  const [staffId, setStaffId] = useState(request.assignedStaff?.id ?? "");
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Assign cleaning of ${where(request)}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!staffId || move.isPending}
            onClick={() => move.mutate({ request, move: { kind: "assign", staffId } }, { onSuccess: () => (toast("Cleaning assigned"), onClose()) })}
          >
            Assign
          </Button>
        </>
      }
    >
      {move.error && (
        <Alert tone="critical" title="Not assigned">
          {move.error.message}
        </Alert>
      )}
      <Field label="Staff member" htmlFor="hk-staff" required>
        <Select id="hk-staff" value={staffId} onChange={(e) => setStaffId(e.target.value)}>
          <option value="">Choose</option>
          {staff.data?.data.map((s) => (
            <option key={s.id} value={s.id}>
              {s.fullName}
            </option>
          ))}
        </Select>
      </Field>
    </Dialog>
  );
}

export function DoneDialog({ request, onClose }: { request: HousekeepingRequest; onClose: () => void }) {
  const move = useMoveCleaningRequest();
  const [checked, setChecked] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const all = request.checklist.every((c) => checked.includes(c.item));
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Finish cleaning of ${where(request)}`}
      description="Tick every item on the checklist."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!all || move.isPending}
            onClick={() => move.mutate({ request, move: { kind: "done", checked, note: note.trim() || null } }, { onSuccess: () => (toast("Cleaning marked done"), onClose()) })}
          >
            Mark done
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {move.error && (
          <Alert tone="critical" title="Not saved">
            {move.error.message}
          </Alert>
        )}
        {request.checklist.map((c, i) => (
          <Checkbox
            key={c.item}
            id={`hk-check-${i}`}
            label={c.item}
            checked={checked.includes(c.item)}
            onChange={(e) => setChecked((list) => (e.target.checked ? [...list, c.item] : list.filter((x) => x !== c.item)))}
          />
        ))}
        <Field label="Note (optional)" htmlFor="hk-done-note">
          <Input id="hk-done-note" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}

export function CancelDialog({ request, onClose }: { request: HousekeepingRequest; onClose: () => void }) {
  const move = useMoveCleaningRequest();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(reasonSchema), defaultValues: { reason: "" } });
  const submit = handleSubmit(({ reason }) => move.mutate({ request, move: { kind: "cancel", reason } }, { onSuccess: () => (toast("Request cancelled"), onClose()) }));
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Cancel cleaning of ${where(request)}?`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Keep the request
          </Button>
          <Button variant="danger" type="submit" form="hk-cancel-form" disabled={move.isPending}>
            Cancel request
          </Button>
        </>
      }
    >
      <form id="hk-cancel-form" onSubmit={submit} noValidate className="flex flex-col gap-3">
        {move.error && (
          <Alert tone="critical" title="Not cancelled">
            {move.error.message}
          </Alert>
        )}
        <Field label="Reason" htmlFor="hk-cancel-reason" required error={errors.reason?.message}>
          <Input id="hk-cancel-reason" invalid={!!errors.reason} {...register("reason")} />
        </Field>
      </form>
    </Dialog>
  );
}
