"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input, Select } from "@/shared/components/field";
import { DateTimePicker } from "@/shared/components/date-picker";
import { applyApiErrors } from "@/shared/lib/forms";
import { toast } from "@/shared/lib/toast";
import { useRecordBackup } from "../hooks/use-sysadmin";
import { backupSchema, backupToBody, toLocalInput, type BackupFormInput, type BackupFormValues } from "../schemas/sysadmin-schemas";
import { BACKUP_STATUS_LABELS, BACKUP_STATUSES, BACKUP_TYPE_LABELS, BACKUP_TYPES } from "../types";

export function BackupDialog({ onClose }: { onClose: () => void }) {
  const record = useRecordBackup();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<BackupFormInput, unknown, BackupFormValues>({
    resolver: zodResolver(backupSchema),
    defaultValues: { ranAt: toLocalInput(new Date().toISOString()), type: "FULL", status: "SUCCESS", sizeMb: "", location: "", note: "" },
  });
  const submit = handleSubmit((values) => {
    setFormError(null);
    record.mutate(backupToBody(values), {
      onSuccess: () => {
        toast("Backup run recorded");
        onClose();
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["ranAt", "type", "status", "sizeMb", "location", "note"])),
    });
  });
  return (
    <Dialog
      open
      onClose={onClose}
      title="Record backup run"
      description="Log a backup or a restore test after it runs, whether it worked or not."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="backup-form" disabled={record.isPending}>
            Record backup run
          </Button>
        </>
      }
    >
      <form id="backup-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Backup run not recorded">
            {formError}
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Ran at" htmlFor="bk-ran" required error={errors.ranAt?.message}>
            <DateTimePicker id="bk-ran" className="font-mono" invalid={!!errors.ranAt} {...register("ranAt")} />
          </Field>
          <Field label="Type" htmlFor="bk-type">
            <Select id="bk-type" {...register("type")}>
              {BACKUP_TYPES.map((t) => (
                <option key={t} value={t}>
                  {BACKUP_TYPE_LABELS[t]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Result" htmlFor="bk-status">
            <Select id="bk-status" {...register("status")}>
              {BACKUP_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {BACKUP_STATUS_LABELS[s]}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
          <Field label="Size (MB)" htmlFor="bk-size" error={errors.sizeMb?.message}>
            <Input id="bk-size" inputMode="numeric" className="font-mono" invalid={!!errors.sizeMb} {...register("sizeMb")} />
          </Field>
          <Field label="Location" htmlFor="bk-location" hint="Bucket, disk or tape label" error={errors.location?.message}>
            <Input id="bk-location" autoComplete="off" {...register("location")} />
          </Field>
        </div>
        <Field label="Note (optional)" htmlFor="bk-note" error={errors.note?.message}>
          <Input id="bk-note" {...register("note")} />
        </Field>
      </form>
    </Dialog>
  );
}
