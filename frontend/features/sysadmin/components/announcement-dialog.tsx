"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input, Select, Textarea } from "@/shared/components/field";
import { DateTimePicker } from "@/shared/components/date-picker";
import { applyApiErrors } from "@/shared/lib/forms";
import { toast } from "@/shared/lib/toast";
import { useCreateAnnouncement, useUpdateAnnouncement } from "../hooks/use-sysadmin";
import { announcementDefaults, announcementSchema, announcementToBody, type AnnouncementFormInput, type AnnouncementFormValues } from "../schemas/sysadmin-schemas";
import { ANNOUNCEMENT_KINDS, KIND_LABELS, SEVERITIES, SEVERITY_LABELS, type Announcement } from "../types";

const FIELDS = ["kind", "title", "message", "severity", "startsAt", "endsAt"] as const;

// Post a new announcement, or edit one (sends the version it loaded).
export function AnnouncementDialog({ announcement, onClose }: { announcement?: Announcement; onClose: () => void }) {
  const create = useCreateAnnouncement();
  const update = useUpdateAnnouncement();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<AnnouncementFormInput, unknown, AnnouncementFormValues>({ resolver: zodResolver(announcementSchema), defaultValues: announcementDefaults(announcement) });

  const onError = (error: unknown) => setFormError(applyApiErrors(error, setError, FIELDS));
  const submit = handleSubmit((values) => {
    setFormError(null);
    const body = announcementToBody(values);
    if (announcement) {
      update.mutate(
        { id: announcement.id, version: announcement.version, ...body },
        {
          onSuccess: () => {
            toast("Announcement saved");
            onClose();
          },
          onError,
        },
      );
    } else {
      create.mutate(body, {
        onSuccess: () => {
          toast("Announcement posted");
          onClose();
        },
        onError,
      });
    }
  });
  const pending = create.isPending || update.isPending;

  return (
    <Dialog
      open
      onClose={onClose}
      title={announcement ? "Edit announcement" : "Post announcement"}
      description="Shown as a banner to logged-in staff between the start and end. Use Maintenance for planned downtime."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="announcement-form" disabled={pending}>
            {announcement ? "Save announcement" : "Post announcement"}
          </Button>
        </>
      }
    >
      <form id="announcement-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Announcement not saved">
            {formError}
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Kind" htmlFor="ann-kind">
            <Select id="ann-kind" {...register("kind")}>
              {ANNOUNCEMENT_KINDS.map((k) => (
                <option key={k} value={k}>
                  {KIND_LABELS[k]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Severity" htmlFor="ann-severity" required error={errors.severity?.message}>
            <Select id="ann-severity" invalid={!!errors.severity} {...register("severity")}>
              {SEVERITIES.map((s) => (
                <option key={s} value={s}>
                  {SEVERITY_LABELS[s]}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Title" htmlFor="ann-title" required error={errors.title?.message}>
          <Input id="ann-title" autoComplete="off" invalid={!!errors.title} {...register("title")} />
        </Field>
        <Field label="Message" htmlFor="ann-message" required error={errors.message?.message}>
          <Textarea id="ann-message" rows={3} invalid={!!errors.message} {...register("message")} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Starts" htmlFor="ann-starts" required error={errors.startsAt?.message}>
            <DateTimePicker id="ann-starts" className="font-mono" invalid={!!errors.startsAt} {...register("startsAt")} />
          </Field>
          <Field label="Ends (optional)" htmlFor="ann-ends" hint="Blank: until you end it" error={errors.endsAt?.message}>
            <DateTimePicker id="ann-ends" className="font-mono" invalid={!!errors.endsAt} {...register("endsAt")} />
          </Field>
        </div>
        <Field label="Only for roles (optional)" htmlFor="ann-audience" hint="Role keys separated by commas, e.g. nurse, doctor. Blank: everyone" error={errors.audience?.message}>
          <Input id="ann-audience" autoComplete="off" className="font-mono" {...register("audience")} />
        </Field>
      </form>
    </Dialog>
  );
}
