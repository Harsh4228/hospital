"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Dialog } from "@/shared/components/dialog";
import { Checkbox, Field, Input } from "@/shared/components/field";
import { applyApiErrors } from "@/shared/lib/forms";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useCreateUser, useRoles, useUpdateUser } from "../hooks/use-auth";
import { createUserSchema, editUserSchema, type CreateUserValues, type UserFormInput } from "../schemas/auth-schemas";
import type { User } from "../types";
import { TemporaryPasswordNotice } from "./temporary-password-notice";

const FIELDS = ["fullName", "email", "phone", "roleIds", "temporaryPassword"] as const;

interface UserFormDialogProps {
  // Edit this user, or create a new one when null.
  user: User | null;
  open: boolean;
  onClose: () => void;
}

export function UserFormDialog({ user, open, onClose }: UserFormDialogProps) {
  const router = useRouter();
  const roles = useRoles(open);
  const mine = useSessionInfo().permissions;
  // The API refuses to give a role with permissions you lack; one the user already has can stay.
  const canGive = (role: { id: string; permissions: string[] }) =>
    role.permissions.every((p) => mine.has(p)) || !!user?.roles.some((r) => r.id === role.id);
  const createUser = useCreateUser();
  const updateUser = useUpdateUser();
  const [formError, setFormError] = useState<string | null>(null);
  // After creating with a generated password: show it once before closing.
  const [created, setCreated] = useState<{ id: string; fullName: string; password: string } | null>(null);
  const isEdit = user !== null;

  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors },
  } = useForm<UserFormInput, unknown, CreateUserValues>({
    resolver: zodResolver(isEdit ? editUserSchema : createUserSchema),
    values: {
      fullName: user?.fullName ?? "",
      email: user?.email ?? "",
      phone: user?.phone ?? "",
      roleIds: user?.roles.map((r) => r.id) ?? [],
      temporaryPassword: "",
    },
  });

  const close = () => {
    setCreated(null);
    setFormError(null);
    reset();
    onClose();
  };

  const pending = createUser.isPending || updateUser.isPending;

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    const onError = (error: unknown) => setFormError(applyApiErrors(error, setError, FIELDS));
    if (isEdit) {
      const { fullName, email, phone, roleIds } = values;
      updateUser.mutate({ id: user.id, values: { fullName, email, phone, roleIds }, version: user.version }, { onSuccess: () => { close(); toast("User saved"); }, onError });
    } else {
      createUser.mutate(values, {
        onSuccess: (newUser) => {
          if (newUser.temporaryPassword) setCreated({ id: newUser.id, fullName: newUser.fullName, password: newUser.temporaryPassword });
          else close();
        },
        onError,
      });
    }
  });

  if (created) {
    return (
      <Dialog
        open={open}
        onClose={close}
        title="Login created"
        footer={
          <>
            <Button variant="secondary" onClick={close}>
              Done
            </Button>
            <Button
              onClick={() => {
                const id = created.id;
                close();
                router.push(`/settings/users/${id}`);
              }}
            >
              Open user
            </Button>
          </>
        }
      >
        <TemporaryPasswordNotice userName={created.fullName} password={created.password} />
      </Dialog>
    );
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      title={isEdit ? `Edit ${user.fullName}` : "Add user"}
      description={isEdit ? undefined : "For staff with a profile, create the login from their staff page instead, so the two are linked."}
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" form="user-form" disabled={pending}>
            {pending ? "Saving…" : isEdit ? "Save changes" : "Add user"}
          </Button>
        </>
      }
    >
      <form id="user-form" onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {formError && <Alert tone="critical" title="Not saved">{formError}</Alert>}
        <Field label="Full name" htmlFor="fullName" required error={errors.fullName?.message}>
          <Input id="fullName" autoComplete="off" invalid={!!errors.fullName} {...register("fullName")} />
        </Field>
        <Field label="Work email" htmlFor="email" required hint="Used to log in." error={errors.email?.message}>
          <Input id="email" type="email" autoComplete="off" invalid={!!errors.email} {...register("email")} />
        </Field>
        <Field label="Phone (optional)" htmlFor="phone" error={errors.phone?.message}>
          <Input id="phone" type="tel" className="max-w-56 font-mono" invalid={!!errors.phone} {...register("phone")} />
        </Field>
        <fieldset className="flex flex-col gap-2">
          <legend className="text-label font-medium text-ink">
            Roles <span className="text-critical">*</span>
          </legend>
          <p className="text-caption text-ink-muted">
            Tick every role this person works in. They get the permissions of all of them.
            {roles.data?.some((role) => !canGive(role)) && " You can only give roles whose permissions you have yourself."}
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {roles.data?.map((role) => (
              <Checkbox key={role.id} id={`role-${role.id}`} value={role.id} label={role.name} description={role.description ?? undefined} disabled={!canGive(role)} {...register("roleIds")} />
            ))}
          </div>
          {errors.roleIds && <p className="text-label font-medium text-critical">{errors.roleIds.message}</p>}
        </fieldset>
        {!isEdit && (
          <Field
            label="Temporary password (optional)"
            htmlFor="temporaryPassword"
            hint="Leave empty to generate one. Either way, they choose their own at first login."
            error={errors.temporaryPassword?.message}
          >
            <Input id="temporaryPassword" type="text" autoComplete="off" className="max-w-72 font-mono" invalid={!!errors.temporaryPassword} {...register("temporaryPassword")} />
          </Field>
        )}
      </form>
    </Dialog>
  );
}
