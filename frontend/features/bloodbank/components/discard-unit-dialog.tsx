"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input } from "@/shared/components/field";
import { toast } from "@/shared/lib/toast";
import { useDiscardUnit } from "../hooks/use-bloodbank";
import { reasonSchema } from "../schemas/bloodbank-schemas";
import { COMPONENT_LABELS, GROUP_LABELS, type BloodUnit } from "../types";

// Discard one bag with a reason. The bag is kept, marked discarded.
export function DiscardUnitDialog({ unit, onClose }: { unit: BloodUnit; onClose: () => void }) {
  const discard = useDiscardUnit();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.input<typeof reasonSchema>, unknown, z.output<typeof reasonSchema>>({
    resolver: zodResolver(reasonSchema),
    defaultValues: { reason: unit.expired ? "Expired" : "" },
  });
  const submit = handleSubmit(({ reason }) =>
    discard.mutate(
      { unit, reason },
      {
        onSuccess: (u) => {
          toast(`Bag ${u.bagNumber} discarded`);
          onClose();
        },
      },
    ),
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Discard bag ${unit.bagNumber}?`}
      description={`${GROUP_LABELS[unit.bloodGroup]} ${COMPONENT_LABELS[unit.component]}. It leaves stock at once and is kept on record with your reason.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Keep the bag
          </Button>
          <Button variant="danger" type="submit" form="discard-unit-form" disabled={discard.isPending}>
            Discard bag
          </Button>
        </>
      }
    >
      <form id="discard-unit-form" onSubmit={submit} noValidate className="flex flex-col gap-3">
        {discard.error && (
          <Alert tone="critical" title="Not discarded">
            {discard.error.message}
          </Alert>
        )}
        <Field label="Reason" htmlFor="discard-reason" required error={errors.reason?.message} hint="e.g. Expired, Bag leaking, Clotted">
          <Input id="discard-reason" invalid={!!errors.reason} {...register("reason")} />
        </Field>
      </form>
    </Dialog>
  );
}
