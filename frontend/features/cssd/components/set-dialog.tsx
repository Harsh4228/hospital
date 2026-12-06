"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useActiveDepartments } from "@/features/settings";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Dialog } from "@/shared/components/dialog";
import { Checkbox, Field, Input, Select, Textarea } from "@/shared/components/field";
import { applyApiErrors } from "@/shared/lib/forms";
import { toast } from "@/shared/lib/toast";
import { useSaveSet } from "../hooks/use-cssd";
import { contentsToText, setSchema, toSetBody, type SetFormInput, type SetFormValues } from "../schemas/cssd-schemas";
import type { CssdSet } from "../types";

export function SetDialog({ set, onClose }: { set: CssdSet | null; onClose: () => void }) {
  const departments = useActiveDepartments();
  const save = useSaveSet();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<SetFormInput, unknown, SetFormValues>({
    resolver: zodResolver(setSchema),
    defaultValues: {
      code: set?.code ?? "",
      name: set?.name ?? "",
      contents: set ? contentsToText(set.contents) : "",
      departmentId: set?.department?.id ?? "",
      sterileDays: String(set?.sterileDays ?? 30),
      isActive: set?.isActive ?? true,
    },
  });
  const submit = handleSubmit((v) => {
    setFormError(null);
    save.mutate(
      { id: set?.id, version: set?.version, body: toSetBody(v) },
      {
        onSuccess: (s) => {
          toast(set ? `Set ${s.code} saved` : `Set ${s.code} added`);
          onClose();
        },
        onError: (e) => setFormError(applyApiErrors(e, setError, ["code", "name", "contents", "departmentId", "sterileDays"])),
      },
    );
  });
  return (
    <Dialog
      open
      onClose={onClose}
      title={set ? `Edit ${set.code}` : "Add an instrument set"}
      description={set ? undefined : "A new set starts as returned (dirty): sterilise it before first use."}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="cssd-set-form" disabled={save.isPending}>
            {set ? "Save set" : "Add set"}
          </Button>
        </>
      }
    >
      <form id="cssd-set-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Not saved">
            {formError}
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
          <Field label="Code" htmlFor="cssd-set-code" required error={errors.code?.message}>
            <Input id="cssd-set-code" className="font-mono uppercase" invalid={!!errors.code} {...register("code")} />
          </Field>
          <Field label="Name" htmlFor="cssd-set-name" required error={errors.name?.message}>
            <Input id="cssd-set-name" invalid={!!errors.name} {...register("name")} />
          </Field>
        </div>
        <Field label="Contents" htmlFor="cssd-set-contents" hint={'One instrument per line, e.g. "2 x Mayo scissors"'} error={errors.contents?.message}>
          <Textarea id="cssd-set-contents" rows={6} invalid={!!errors.contents} {...register("contents")} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Department"
            htmlFor="cssd-set-dept"
            hint="Where the set belongs"
            error={errors.departmentId?.message ?? (departments.error ? "The departments could not load. Close and try again." : undefined)}
          >
            <Select id="cssd-set-dept" disabled={departments.isPending} {...register("departmentId")}>
              <option value="">{departments.isPending ? "Loading departments…" : "None"}</option>
              {departments.data?.data.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Sterile for (days)" htmlFor="cssd-set-days" required hint="After the cycle ends" error={errors.sterileDays?.message}>
            <Input id="cssd-set-days" inputMode="numeric" className="font-mono" invalid={!!errors.sterileDays} {...register("sterileDays")} />
          </Field>
        </div>
        <Checkbox id="cssd-set-active" label="In use" description="Sets not in use are hidden from the board and cannot be loaded or issued." {...register("isActive")} />
      </form>
    </Dialog>
  );
}
