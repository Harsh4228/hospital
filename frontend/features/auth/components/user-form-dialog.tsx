"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input, Select } from "@/shared/components/field";
import { applyApiErrors } from "@/shared/lib/forms";
import { useCreateUser, useRoles, useUpdateUser } from "../hooks/use-auth";
import { createUserSchema, editUserSchema, type CreateUserValues, type UserFormInput } from "../schemas/auth-schemas";
import type { User } from "../types";
import { TemporaryPasswordNotice } from "./temporary-password-notice";

const FIELDS = ["fullName", "email", "phone", "roleId", "temporaryPassword"] as const;

interface UserFormDialogProps {
  // Edit this user, or create a new one when null.
  user: User | null;
  open: boolean;
  onClose: () => void;
}

export function UserFormDialog({ user, open, onClose }: UserFormDialogProps) {
  const router = useRouter();
  const roles = useRoles(open);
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
      roleId: user?.roleId ?? "",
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
      const { fullName, email, phone, roleId } = values;
      updateUser.mutate({ id: user.id, values: { fullName, email, phone, roleId } }, { onSuccess: close, onError });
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
        <Field label="Role" htmlFor="roleId" required hint="Decides what this person can see and do." error={errors.roleId?.message}>
          <Select id="roleId" className="max-w-72" invalid={!!errors.roleId} {...register("roleId")}>
            <option value="">Choose a role</option>
            {roles.data?.map((role) => (
              <option key={role.id} value={role.id}>
                {role.name}
              </option>
            ))}
          </Select>
        </Field>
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
