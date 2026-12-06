"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Droplet, Plus } from "lucide-react";
import { useState } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Dialog } from "@/shared/components/dialog";
import { Checkbox, Field, Input, Select } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { useListState } from "@/shared/hooks/use-list-state";
import { applyApiErrors } from "@/shared/lib/forms";
import { formatDay, formatPhone } from "@/shared/lib/format";
import { toast } from "@/shared/lib/toast";
import { useDonors, useRecordDonation, useRegisterDonor } from "../hooks/use-bloodbank";
import { donationSchema, donationToBody, donorSchema, donorToBody, type DonationFormInput, type DonationFormValues, type DonorFormInput, type DonorFormValues } from "../schemas/bloodbank-schemas";
import { BLOOD_GROUPS, COMPONENT_LABELS, COMPONENTS, GROUP_LABELS, type BloodDonor, type BloodGroup } from "../types";

export function RegisterDonorDialog({ onClose }: { onClose: () => void }) {
  const registerDonor = useRegisterDonor();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<DonorFormInput, unknown, DonorFormValues>({
    resolver: zodResolver(donorSchema),
    defaultValues: { fullName: "", phone: "", gender: "", bloodGroup: "" as BloodGroup, dateOfBirth: "", lastDonationAt: "" },
  });
  const submit = handleSubmit((values) => {
    setFormError(null);
    registerDonor.mutate(donorToBody(values), {
      onSuccess: (d) => {
        toast(`Donor ${d.donorNumber} registered`);
        onClose();
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["fullName", "phone", "bloodGroup", "dateOfBirth", "lastDonationAt"])),
    });
  });
  return (
    <Dialog
      open
      onClose={onClose}
      title="Register donor"
      description="Donors must be 18 to 65 years old. No ID number is stored."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="donor-form" disabled={registerDonor.isPending}>
            Register donor
          </Button>
        </>
      }
    >
      <form id="donor-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Donor not registered">
            {formError}
          </Alert>
        )}
        <Field label="Full name" htmlFor="donor-name" required error={errors.fullName?.message}>
          <Input id="donor-name" autoComplete="off" invalid={!!errors.fullName} {...register("fullName")} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Phone" htmlFor="donor-phone" required error={errors.phone?.message}>
            <Input id="donor-phone" inputMode="tel" className="font-mono" invalid={!!errors.phone} {...register("phone")} />
          </Field>
          <Field label="Sex" htmlFor="donor-gender">
            <Select id="donor-gender" {...register("gender")}>
              <option value="">Not given</option>
              <option value="MALE">Male</option>
              <option value="FEMALE">Female</option>
              <option value="OTHER">Other</option>
            </Select>
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Blood group" htmlFor="donor-group" required error={errors.bloodGroup?.message}>
            <Select id="donor-group" invalid={!!errors.bloodGroup} {...register("bloodGroup")}>
              <option value="">Choose</option>
              {BLOOD_GROUPS.map((g) => (
                <option key={g} value={g}>
                  {GROUP_LABELS[g]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Date of birth" htmlFor="donor-dob" required error={errors.dateOfBirth?.message}>
            <DatePicker id="donor-dob" className="font-mono" invalid={!!errors.dateOfBirth} {...register("dateOfBirth")} />
          </Field>
          <Field label="Last donation (optional)" htmlFor="donor-last" error={errors.lastDonationAt?.message}>
            <DatePicker id="donor-last" className="font-mono" invalid={!!errors.lastDonationAt} {...register("lastDonationAt")} />
          </Field>
        </div>
      </form>
    </Dialog>
  );
}

const DEFAULT_BAG_ML: Record<(typeof COMPONENTS)[number], string> = { WHOLE_BLOOD: "450", PRBC: "280", FFP: "200", PLATELETS: "50", CRYO: "15" };

export function RecordDonationDialog({ donor, onClose }: { donor: BloodDonor; onClose: () => void }) {
  const record = useRecordDonation();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<DonationFormInput, unknown, DonationFormValues>({
    resolver: zodResolver(donationSchema),
    defaultValues: {
      kind: "WHOLE_BLOOD",
      volumeMl: "450",
      hemoglobinGdl: "",
      weightKg: "",
      components: COMPONENTS.map((c) => ({ component: c, selected: c === "PRBC" || c === "FFP", volumeMl: DEFAULT_BAG_ML[c] })),
      note: "",
    },
  });
  const { fields } = useFieldArray({ control, name: "components" });
  const components = useWatch({ control, name: "components" });
  const submit = handleSubmit((values) => {
    setFormError(null);
    record.mutate(donationToBody(values, donor.id), {
      onSuccess: (d) => {
        toast(`Donation recorded: ${d.units.map((u) => u.bagNumber).join(", ")}`);
        onClose();
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["volumeMl", "hemoglobinGdl", "weightKg", "note"])),
    });
  });
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Record donation: ${donor.fullName}`}
      description={`${GROUP_LABELS[donor.bloodGroup]}, ${donor.donorNumber}. Bags wait in quarantine until the screening result is recorded.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="donation-form" disabled={record.isPending}>
            Record donation
          </Button>
        </>
      }
    >
      <form id="donation-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Donation not recorded">
            {formError}
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Donation" htmlFor="don-kind">
            <Select id="don-kind" {...register("kind")}>
              <option value="WHOLE_BLOOD">Whole blood</option>
              <option value="APHERESIS">Apheresis</option>
            </Select>
          </Field>
          <Field label="Volume collected (ml)" htmlFor="don-volume" required error={errors.volumeMl?.message}>
            <Input id="don-volume" inputMode="numeric" className="font-mono" invalid={!!errors.volumeMl} {...register("volumeMl")} />
          </Field>
          <Field label="Haemoglobin (g/dL)" htmlFor="don-hb" hint="12.5 or more" error={errors.hemoglobinGdl?.message}>
            <Input id="don-hb" inputMode="decimal" className="font-mono" invalid={!!errors.hemoglobinGdl} {...register("hemoglobinGdl")} />
          </Field>
          <Field label="Weight (kg)" htmlFor="don-weight" hint="45 or more" error={errors.weightKg?.message}>
            <Input id="don-weight" inputMode="decimal" className="font-mono" invalid={!!errors.weightKg} {...register("weightKg")} />
          </Field>
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-label font-medium">Bags made</legend>
          {errors.components?.message && <p className="text-caption text-critical">{errors.components.message}</p>}
          {errors.components?.root?.message && <p className="text-caption text-critical">{errors.components.root.message}</p>}
          {fields.map((f, i) => (
            <div key={f.id} className="grid grid-cols-[1fr_8rem] items-center gap-3">
              <Checkbox id={`don-c-${f.component}`} label={COMPONENT_LABELS[f.component]} {...register(`components.${i}.selected`)} />
              {components?.[i]?.selected && (
                <Field label={`${COMPONENT_LABELS[f.component]} ml`} htmlFor={`don-ml-${f.component}`} error={errors.components?.[i]?.volumeMl?.message} className="[&>label]:sr-only">
                  <Input id={`don-ml-${f.component}`} inputMode="numeric" className="font-mono" {...register(`components.${i}.volumeMl`)} />
                </Field>
              )}
            </div>
          ))}
        </fieldset>
        <Field label="Note (optional)" htmlFor="don-note">
          <Input id="don-note" {...register("note")} />
        </Field>
      </form>
    </Dialog>
  );
}

function Eligibility({ donor }: { donor: BloodDonor }) {
  if (donor.eligibility.eligible) return <StatusPill tone="success">May donate</StatusPill>;
  return (
    <span className="flex flex-col items-start gap-0.5">
      <StatusPill tone={donor.isActive ? "warning" : "critical"}>{donor.isActive ? "Deferred" : "Withdrawn"}</StatusPill>
      <span className="text-caption text-ink-muted">{donor.eligibility.reason}</span>
      {donor.eligibility.nextEligibleOn && <span className="text-caption text-ink-muted">From {formatDay(donor.eligibility.nextEligibleOn)}</span>}
    </span>
  );
}

export function DonorsPage() {
  const canManage = usePermission("bloodbank.donors.manage");
  const list = useListState({ filters: { bloodGroup: "", eligible: "" } });
  const donors = useDonors({
    ...list.query,
    bloodGroup: (list.filters.bloodGroup || undefined) as BloodGroup | undefined,
    eligible: list.filters.eligible === "true" ? "true" : undefined,
  });
  const [registering, setRegistering] = useState(false);
  const [donating, setDonating] = useState<BloodDonor | null>(null);

  const columns: Column<BloodDonor>[] = [
    {
      key: "donor",
      header: "Donor",
      sortKey: "fullName",
      cell: (d) => (
        <span className="flex flex-col">
          <span className="font-medium">{d.fullName}</span>
          <span className="font-mono text-caption text-ink-muted">{d.donorNumber}</span>
        </span>
      ),
    },
    { key: "group", header: "Group", cell: (d) => <span className="font-mono font-semibold">{GROUP_LABELS[d.bloodGroup]}</span> },
    { key: "phone", header: "Phone", cell: (d) => <span className="font-mono">{formatPhone(d.phone)}</span> },
    { key: "last", header: "Last donation", sortKey: "lastDonationAt", cell: (d) => <span className="font-mono text-label">{formatDay(d.lastDonationAt)}</span> },
    { key: "eligible", header: "Today", cell: (d) => <Eligibility donor={d} /> },
  ];

  return (
    <>
      <PageHeader
        title="Donors"
        description="Registered blood donors and whether they may give today (18 to 65 years, 90 days between whole-blood donations)."
        actions={
          canManage && (
            <Button onClick={() => setRegistering(true)}>
              <Plus size={18} aria-hidden /> Register donor
            </Button>
          )
        }
      />
      <DataTable
        caption="Donors"
        columns={columns}
        rows={donors.data?.data}
        rowKey={(d) => d.id}
        loading={donors.isPending}
        busy={donors.isPlaceholderData}
        error={donors.error?.message}
        emptyMessage="No donor matches. Register the donor first."
        sort={list.sort}
        onSortChange={list.setSort}
        toolbar={
          <div className="flex flex-wrap items-end gap-3">
            <SearchInput label="Find a donor" placeholder="Name, donor number or phone" value={list.search} onChange={list.setSearch} />
            <Field label="Group" htmlFor="donor-filter-group">
              <Select id="donor-filter-group" value={list.filters.bloodGroup} onChange={(e) => list.setFilter("bloodGroup", e.target.value)}>
                <option value="">All groups</option>
                {BLOOD_GROUPS.map((g) => (
                  <option key={g} value={g}>
                    {GROUP_LABELS[g]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Show" htmlFor="donor-filter-eligible">
              <Select id="donor-filter-eligible" value={list.filters.eligible} onChange={(e) => list.setFilter("eligible", e.target.value)}>
                <option value="">All donors</option>
                <option value="true">May donate today</option>
              </Select>
            </Field>
          </div>
        }
        actions={(d) =>
          canManage && d.eligibility.eligible ? (
            <Button size="sm" variant="secondary" onClick={() => setDonating(d)}>
              <Droplet size={16} aria-hidden /> Record donation
            </Button>
          ) : null
        }
        pagination={donors.data && { ...donors.data.meta, onPageChange: list.setPage }}
      />
      {registering && <RegisterDonorDialog onClose={() => setRegistering(false)} />}
      {donating && <RecordDonationDialog donor={donating} onClose={() => setDonating(null)} />}
    </>
  );
}
