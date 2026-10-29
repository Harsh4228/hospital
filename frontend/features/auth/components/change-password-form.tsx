"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Field, Input } from "@/shared/components/field";
import { applyApiErrors } from "@/shared/lib/forms";
import { useChangePassword, useMe } from "../hooks/use-auth";
import { changePasswordSchema, type ChangePasswordValues } from "../schemas/auth-schemas";

const FIELDS = ["currentPassword", "newPassword", "confirmPassword"] as const;

export function ChangePasswordForm() {
  const router = useRouter();
  const me = useMe();
  const changePassword = useChangePassword();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ChangePasswordValues>({ resolver: zodResolver(changePasswordSchema) });

  const forced = me.data?.user.mustChangePassword ?? false;

  const onSubmit = handleSubmit(({ currentPassword, newPassword }) => {
    setFormError(null);
    changePassword.mutate(
      { currentPassword, newPassword },
      {
        onSuccess: () => router.replace("/dashboard"),
        onError: (error) => setFormError(applyApiErrors(error, setError, FIELDS)),
      },
    );
  });

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {forced && (
        <Alert tone="warning" title="Set your own password">
          You logged in with a temporary password. Choose a new one to continue.
        </Alert>
      )}
      {formError && <Alert tone="critical" title="Password not changed">{formError}</Alert>}

      <Field label={forced ? "Temporary password" : "Current password"} htmlFor="currentPassword" error={errors.currentPassword?.message}>
        <Input id="currentPassword" type="password" autoComplete="current-password" invalid={!!errors.currentPassword} {...register("currentPassword")} />
      </Field>
      <Field
        label="New password"
        htmlFor="newPassword"
        hint="At least 10 characters, with a letter and a number."
        error={errors.newPassword?.message}
      >
        <Input id="newPassword" type="password" autoComplete="new-password" invalid={!!errors.newPassword} {...register("newPassword")} />
      </Field>
      <Field label="Repeat new password" htmlFor="confirmPassword" error={errors.confirmPassword?.message}>
        <Input id="confirmPassword" type="password" autoComplete="new-password" invalid={!!errors.confirmPassword} {...register("confirmPassword")} />
      </Field>

      <div className="mt-2 flex flex-wrap gap-2">
        <Button type="submit" disabled={changePassword.isPending}>
          {changePassword.isPending ? "Saving…" : "Change password"}
        </Button>
        {!forced && (
          <Button variant="secondary" onClick={() => router.back()}>
            Cancel
          </Button>
        )}
      </div>
      <p className="text-caption text-ink-muted">You stay logged in here; other devices are logged out.</p>
    </form>
  );
}
