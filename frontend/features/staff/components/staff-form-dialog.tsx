"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { roleNames, useUsers } from "@/features/auth";
import { useActiveDepartments } from "@/features/settings";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Dialog } from "@/shared/components/dialog";
import { Combobox } from "@/shared/components/combobox";
import { Field, Input, Select } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { useDebouncedValue } from "@/shared/hooks/use-debounced-value";
import { usePermission } from "@/shared/hooks/use-permission";
import { applyApiErrors } from "@/shared/lib/forms";
import { toast } from "@/shared/lib/toast";
import { useCreateStaff, useUpdateStaff } from "../hooks/use-staff";
import { emptyStaff, formToStaffBody, staffSchema, staffToForm, type StaffForm } from "../schemas/staff-schemas";
import { STAFF_TYPE_LABELS, STAFF_TYPES, type StaffProfile } from "../types";

const FIELDS = Object.keys(emptyStaff);

// Add a staff member (staff is null) or edit one.
export function StaffFormDialog({ staff, open, onClose }: { staff: StaffProfile | null; open: boolean; onClose: () => void }) {
  const router = useRouter();
  const create = useCreateStaff();
  const update = useUpdateStaff(staff?.id ?? "");
  const departments = useActiveDepartments();
  const canSeeUsers = usePermission("users.read");
  // Searched on the server: a hospital can have more logins than one page holds.
  const [userSearch, setUserSearch] = useState("");
  const userTerm = useDebouncedValue(userSearch.trim());
  const users = useUsers({ page: 1, pageSize: 20, isActive: true, search: userTerm || undefined }, open && canSeeUsers);
  const [formError, setFormError] = useState<string | null>(null);
  const linkedUser = staff?.user ?? null;
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<StaffForm>({ resolver: zodResolver(staffSchema), values: staff ? staffToForm(staff) : emptyStaff });

  const pending = create.isPending || update.isPending;
  const field = (name: keyof StaffForm) => ({ id: `st-${name}`, invalid: !!errors[name], ...register(name) });

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    const onError = (error: unknown) => setFormError(applyApiErrors(error, setError, FIELDS));
    const body = formToStaffBody(values);
    if (staff) update.mutate({ ...body, version: staff.version }, { onSuccess: () => { onClose(); toast("Staff details saved"); }, onError });
    else create.mutate(body, { onSuccess: (created) => { toast("Staff member added"); router.push(`/staff/${created.id}`); }, onError });
  });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={staff ? `Edit ${staff.fullName}` : "Add staff member"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="staff-form" disabled={pending}>
            {pending ? "Saving…" : staff ? "Save changes" : "Add staff member"}
          </Button>
        </>
      }
    >
      <form id="staff-form" onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
        {formError && (
          <div className="sm:col-span-2">
            <Alert tone="critical" title="Not saved">{formError}</Alert>
          </div>
        )}
        <Field label="Full name" htmlFor="st-fullName" required error={errors.fullName?.message} className="sm:col-span-2">
          <Input autoComplete="off" {...field("fullName")} />
        </Field>
        <Field label="Type" htmlFor="st-staffType" required error={errors.staffType?.message}>
          <Select {...field("staffType")}>
            <option value="">Choose</option>
            {STAFF_TYPES.map((t) => (
              <option key={t} value={t}>
                {STAFF_TYPE_LABELS[t]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Employee number (optional)" htmlFor="st-staffCode" error={errors.staffCode?.message}>
          <Input className="font-mono uppercase" {...field("staffCode")} />
        </Field>
        <Field label="Department (optional)" htmlFor="st-departmentId" error={errors.departmentId?.message}>
          <Controller
            control={control}
            name="departmentId"
            render={({ field: f }) => (
              <Combobox
                id="st-departmentId"
                invalid={!!errors.departmentId}
                loading={departments.isPending}
                placeholder="Type a department"
                emptyMessage="No department matches. Add it under Departments first."
                options={[{ value: "", label: "None" }, ...(departments.data?.data ?? []).map((d) => ({ value: d.id, label: d.name, caption: d.code }))]}
                {...f}
              />
            )}
          />
        </Field>
        <Field label="Designation (optional)" htmlFor="st-designation" hint="For example Consultant, Staff nurse" error={errors.designation?.message}>
          <Input {...field("designation")} />
        </Field>
        <Field label="Specialty (optional)" htmlFor="st-specialty" hint="For example Cardiology" error={errors.specialty?.message}>
          <Input {...field("specialty")} />
        </Field>
        <Field label="Qualifications (optional)" htmlFor="st-qualifications" hint="For example MBBS, MD" error={errors.qualifications?.message}>
          <Input {...field("qualifications")} />
        </Field>
        <Field label="Council registration no. (optional)" htmlFor="st-registrationNumber" error={errors.registrationNumber?.message}>
          <Input className="font-mono" {...field("registrationNumber")} />
        </Field>
        <Field label="ABDM HPR ID (optional)" htmlFor="st-hprId" hint="Healthcare Professional Registry, 14 digits." error={errors.hprId?.message}>
          <Input className="max-w-56 font-mono" inputMode="numeric" placeholder="71-1234-5678-9012" {...field("hprId")} />
        </Field>
        <Field label="Joined on (optional)" htmlFor="st-joinedOn" error={errors.joinedOn?.message}>
          <DatePicker className="max-w-48" {...field("joinedOn")} />
        </Field>
        <Field label="Phone (optional)" htmlFor="st-phone" error={errors.phone?.message}>
          <Input type="tel" className="max-w-56 font-mono" {...field("phone")} />
        </Field>
        <Field label="Email (optional)" htmlFor="st-email" error={errors.email?.message}>
          <Input type="email" {...field("email")} />
        </Field>
        {canSeeUsers && (
          <Field label="Login account (optional)" htmlFor="st-userId" hint="Link the account this person uses to log in to Hospital." error={errors.userId?.message} className="sm:col-span-2">
            <Controller
              control={control}
              name="userId"
              render={({ field: f }) => (
                <Combobox
                  id="st-userId"
                  invalid={!!errors.userId}
                  loading={users.isPending}
                  placeholder="Type a name or email"
                  emptyMessage="No active login matches."
                  onSearchChange={setUserSearch}
                  selectedLabel={linkedUser && f.value === linkedUser.id ? linkedUser.fullName : undefined}
                  options={[
                    { value: "", label: "No login" },
                    // The linked account stays a choice even when it is inactive or not among the matches.
                    ...(linkedUser && !users.data?.data.some((u) => u.id === linkedUser.id)
                      ? [{ value: linkedUser.id, label: linkedUser.fullName, caption: `${linkedUser.email}${linkedUser.isActive ? "" : " · Inactive"}` }]
                      : []),
                    ...(users.data?.data ?? []).map((u) => ({ value: u.id, label: u.fullName, caption: `${u.email} · ${roleNames(u.roles)}` })),
                  ]}
                  {...f}
                />
              )}
            />
          </Field>
        )}
      </form>
    </Dialog>
  );
}
