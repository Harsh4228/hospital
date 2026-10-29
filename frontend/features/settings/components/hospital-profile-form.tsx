"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Field, Input, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { usePermission } from "@/shared/hooks/use-permission";
import { applyApiErrors } from "@/shared/lib/forms";
import { ContentSkeleton } from "@/shared/components/skeleton";
import { useMinimumLoading } from "@/shared/hooks/use-minimum-loading";
import { formatDateTime } from "@/shared/lib/format";
import { useHospital, useUpdateHospital } from "../hooks/use-settings";
import { hospitalSchema, type HospitalFormInput, type HospitalValues } from "../schemas/settings-schemas";
import type { Hospital } from "../types";

const TIME_ZONES = Intl.supportedValuesOf("timeZone");
const FIELDS = Object.keys(hospitalSchema.shape);

function toFormValues(h: Hospital): HospitalFormInput {
  return {
    name: h.name,
    legalName: h.legalName ?? "",
    logoUrl: h.logoUrl ?? "",
    addressLine1: h.addressLine1,
    addressLine2: h.addressLine2 ?? "",
    city: h.city,
    state: h.state,
    postalCode: h.postalCode,
    country: h.country,
    phone: h.phone,
    email: h.email ?? "",
    website: h.website ?? "",
    taxNumber: h.taxNumber ?? "",
    registrationNumber: h.registrationNumber ?? "",
    hfrId: h.hfrId ?? "",
    timezone: h.timezone,
    currency: h.currency,
    sessionIdleMinutes: String(h.sessionIdleMinutes),
  };
}

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-4 border-b border-border pb-6 last:border-b-0 lg:grid-cols-[240px_1fr]">
      <div>
        <h2 className="text-section-title">{title}</h2>
        {description && <p className="text-label text-ink-muted">{description}</p>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}

function HospitalForm({ hospital, canEdit }: { hospital: Hospital; canEdit: boolean }) {
  // The browser lists canonical names only (Asia/Calcutta, not Asia/Kolkata). Keep the saved zone
  // in the list, or the select would silently show, and save, the first zone instead.
  const timeZones = TIME_ZONES.includes(hospital.timezone) ? TIME_ZONES : [hospital.timezone, ...TIME_ZONES];
  const update = useUpdateHospital();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isDirty },
  } = useForm<HospitalFormInput, unknown, HospitalValues>({
    resolver: zodResolver(hospitalSchema),
    defaultValues: toFormValues(hospital),
    disabled: !canEdit,
  });

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    update.mutate({ ...values, version: hospital.version }, {
      onSuccess: (saved) => reset(toFormValues(saved)),
      onError: (error) => setFormError(applyApiErrors(error, setError, FIELDS)),
    });
  });

  const field = (name: keyof HospitalFormInput) => ({ id: name, invalid: !!errors[name], ...register(name) });

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6 rounded-md border border-border bg-surface p-4 sm:p-6">
      {formError && <Alert tone="critical" title="Not saved">{formError}</Alert>}
      {update.isSuccess && !isDirty && <Alert tone="success" title="Hospital profile saved">New prints use these details straight away.</Alert>}

      <Section title="Identity" description="Shown at the top of bills, prescriptions, reports and the discharge summary.">
        <Field label="Hospital name" htmlFor="name" required error={errors.name?.message} className="sm:col-span-2">
          <Input {...field("name")} />
        </Field>
        <Field label="Legal name (optional)" htmlFor="legalName" hint="If different from the name above." error={errors.legalName?.message}>
          <Input {...field("legalName")} />
        </Field>
        <Field label="Logo URL (optional)" htmlFor="logoUrl" hint="Logo upload comes with file storage." error={errors.logoUrl?.message}>
          <Input type="url" {...field("logoUrl")} />
        </Field>
        <Field label="Tax number (optional)" htmlFor="taxNumber" hint="For example a GSTIN." error={errors.taxNumber?.message}>
          <Input className="font-mono" {...field("taxNumber")} />
        </Field>
        <Field label="Registration number (optional)" htmlFor="registrationNumber" error={errors.registrationNumber?.message}>
          <Input className="font-mono" {...field("registrationNumber")} />
        </Field>
        <Field label="ABDM facility ID, HFR (optional)" htmlFor="hfrId" hint="From the Health Facility Registry, for linking records with ABHA later." error={errors.hfrId?.message}>
          <Input className="max-w-56 font-mono uppercase" placeholder="IN2910000123" {...field("hfrId")} />
        </Field>
      </Section>

      <Section title="Address and contact">
        <Field label="Address line 1" htmlFor="addressLine1" required error={errors.addressLine1?.message} className="sm:col-span-2">
          <Input autoComplete="address-line1" {...field("addressLine1")} />
        </Field>
        <Field label="Address line 2 (optional)" htmlFor="addressLine2" error={errors.addressLine2?.message} className="sm:col-span-2">
          <Input autoComplete="address-line2" {...field("addressLine2")} />
        </Field>
        <Field label="City" htmlFor="city" required error={errors.city?.message}>
          <Input {...field("city")} />
        </Field>
        <Field label="State" htmlFor="state" required error={errors.state?.message}>
          <Input {...field("state")} />
        </Field>
        <Field label="Postal code" htmlFor="postalCode" required error={errors.postalCode?.message}>
          <Input className="max-w-40 font-mono" {...field("postalCode")} />
        </Field>
        <Field label="Country code" htmlFor="country" required hint="2 letters, for example IN." error={errors.country?.message}>
          <Input className="max-w-24 font-mono uppercase" maxLength={2} {...field("country")} />
        </Field>
        <Field label="Phone" htmlFor="phone" required error={errors.phone?.message}>
          <Input type="tel" className="max-w-56 font-mono" {...field("phone")} />
        </Field>
        <Field label="Email (optional)" htmlFor="email" error={errors.email?.message}>
          <Input type="email" {...field("email")} />
        </Field>
        <Field label="Website (optional)" htmlFor="website" error={errors.website?.message} className="sm:col-span-2">
          <Input type="url" {...field("website")} />
        </Field>
      </Section>

      <Section title="Regional and security">
        <Field label="Time zone" htmlFor="timezone" required hint="Times are stored in UTC and shown in this zone." error={errors.timezone?.message}>
          <Select {...field("timezone")}>
            {timeZones.map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Currency code" htmlFor="currency" required hint="3 letters, for example INR." error={errors.currency?.message}>
          <Input className="max-w-24 font-mono uppercase" maxLength={3} {...field("currency")} />
        </Field>
        <Field
          label="Log out after inactivity (minutes)"
          htmlFor="sessionIdleMinutes"
          required
          hint="Staff see a warning one minute before. Between 5 and 120."
          error={errors.sessionIdleMinutes?.message}
        >
          <Input type="number" inputMode="numeric" min={5} max={120} className="max-w-24 font-mono" {...field("sessionIdleMinutes")} />
        </Field>
      </Section>

      {canEdit && (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={!isDirty || update.isPending}>
            {update.isPending ? "Saving…" : "Save hospital profile"}
          </Button>
          <Button variant="secondary" disabled={!isDirty} onClick={() => reset()}>
            Undo changes
          </Button>
        </div>
      )}
    </form>
  );
}

export function HospitalProfilePage() {
  const hospital = useHospital();
  const showLoading = useMinimumLoading(hospital.isPending);
  const canEdit = usePermission("settings.hospital.update");
  return (
    <>
      <PageHeader
        title="Hospital profile"
        description={hospital.data ? `Last updated ${formatDateTime(hospital.data.updatedAt, hospital.data.timezone)}` : undefined}
      />
      {!canEdit && <Alert tone="info" title="View only">Only an admin can change the hospital profile.</Alert>}
      {hospital.isError && <Alert tone="critical" title="Hospital profile could not load">{hospital.error.message}</Alert>}
      {showLoading && <ContentSkeleton />}
      {hospital.data && !showLoading && <HospitalForm hospital={hospital.data} canEdit={canEdit} />}
    </>
  );
}
