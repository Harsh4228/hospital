"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { ContentSkeleton } from "@/shared/components/skeleton";
import { useMinimumLoading } from "@/shared/hooks/use-minimum-loading";
import { StatusPill } from "@/shared/components/status-pill";
import { applyApiErrors } from "@/shared/lib/forms";
import { toast } from "@/shared/lib/toast";
import { useSaveTheatre, useTheatres } from "../hooks/use-ot";
import { theatreSchema, type TheatreFormValues } from "../schemas/ot-schemas";
import type { OtTheatre } from "../types";

function TheatreDialog({ theatre, onClose }: { theatre: OtTheatre | null; onClose: () => void }) {
  const save = useSaveTheatre();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<TheatreFormValues>({
    resolver: zodResolver(theatreSchema),
    defaultValues: { code: theatre?.code ?? "", name: theatre?.name ?? "", isActive: theatre?.isActive ?? true },
  });
  const submit = handleSubmit((body) => {
    setFormError(null);
    save.mutate(
      { id: theatre?.id, version: theatre?.version, body },
      {
        onSuccess: () => {
          toast(theatre ? "Theatre saved" : "Theatre added");
          onClose();
        },
        onError: (e) => setFormError(applyApiErrors(e, setError, ["code", "name"])),
      },
    );
  });
  return (
    <Dialog
      open
      onClose={onClose}
      title={theatre ? `Edit ${theatre.code}` : "Add a theatre"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="theatre-form" disabled={save.isPending}>
            {theatre ? "Save theatre" : "Add theatre"}
          </Button>
        </>
      }
    >
      <form id="theatre-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Not saved">
            {formError}
          </Alert>
        )}
        <Field label="Code" htmlFor="th-code" required hint="Short, shown on the schedule, e.g. OT-1" error={errors.code?.message}>
          <Input id="th-code" className="font-mono" invalid={!!errors.code} {...register("code")} />
        </Field>
        <Field label="Name" htmlFor="th-name" required error={errors.name?.message}>
          <Input id="th-name" invalid={!!errors.name} {...register("name")} />
        </Field>
        <label className="flex items-center gap-2">
          <input type="checkbox" className="size-4 accent-primary" {...register("isActive")} />
          In use (shown on the schedule and bookable)
        </label>
      </form>
    </Dialog>
  );
}

export function TheatresPage() {
  const { data, isPending, error } = useTheatres(true);
  const showLoading = useMinimumLoading(isPending);
  const [editing, setEditing] = useState<OtTheatre | null | undefined>(undefined);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="OT setup"
        description="The operation theatres surgeries can be booked into."
        actions={
          <Button onClick={() => setEditing(null)}>
            <Plus size={18} aria-hidden /> Add theatre
          </Button>
        }
      />
      {showLoading || isPending ? (
        <ContentSkeleton />
      ) : error ? (
        <Alert tone="warning" title="Theatres could not load">
          Try again in a moment.
        </Alert>
      ) : data.length === 0 ? (
        <Alert tone="info" title="No theatres yet">
          Add the first theatre to start booking surgeries.
        </Alert>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border bg-surface">
          {data.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-4 px-4 py-3">
              <span>
                <span className="font-mono font-semibold">{t.code}</span> {t.name}
              </span>
              <span className="flex items-center gap-3">
                <StatusPill tone={t.isActive ? "success" : "neutral"}>{t.isActive ? "In use" : "Not in use"}</StatusPill>
                <Button variant="ghost" size="sm" onClick={() => setEditing(t)}>
                  Edit
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {editing !== undefined && <TheatreDialog theatre={editing} onClose={() => setEditing(undefined)} />}
    </div>
  );
}
