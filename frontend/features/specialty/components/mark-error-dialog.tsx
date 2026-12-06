"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input } from "@/shared/components/field";
import { toast } from "@/shared/lib/toast";
import { reasonSchema } from "../schemas/specialty-schemas";

// Marks a record entered in error: it stays visible, struck out, with the reason.
export function MarkErrorDialog({
  what,
  pending,
  error,
  onConfirm,
  onClose,
}: {
  what: string;
  pending: boolean;
  error: Error | null;
  onConfirm: (reason: string, done: () => void) => void;
  onClose: () => void;
}) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<{ reason: string }>({ resolver: zodResolver(reasonSchema), defaultValues: { reason: "" } });
  const submit = handleSubmit(({ reason }) =>
    onConfirm(reason, () => {
      toast(`${what} marked entered in error`);
      onClose();
    }),
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title="Mark entered in error"
      description={`The ${what.toLowerCase()} stays on the record, struck out, with your reason.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="specialty-error-form" disabled={pending}>
            Mark in error
          </Button>
        </>
      }
    >
      <form id="specialty-error-form" onSubmit={submit} noValidate className="flex flex-col gap-3">
        {error && (
          <Alert tone="critical" title="Not marked">
            {error.message}
          </Alert>
        )}
        <Field label="Reason" htmlFor="specialty-error-reason" required error={errors.reason?.message}>
          <Input id="specialty-error-reason" invalid={!!errors.reason} {...register("reason")} />
        </Field>
      </form>
    </Dialog>
  );
}

export function InErrorNote({ reason }: { reason: string | null }) {
  return <span className="text-caption text-ink-muted">Entered in error{reason ? `: ${reason}` : ""}</span>;
}
