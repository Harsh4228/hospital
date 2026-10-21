"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input } from "@/shared/components/field";
import { applyApiErrors } from "@/shared/lib/forms";
import { useResetPassword } from "../hooks/use-auth";
import { resetPasswordSchema } from "../schemas/auth-schemas";
import type { User } from "../types";

export function ResetPasswordDialog({ user, onClose }: { user: User | null; onClose: () => void }) {
  const resetPassword = useResetPassword();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors },
  } = useForm<{ temporaryPassword: string }>({ resolver: zodResolver(resetPasswordSchema) });

  const close = () => {
    reset();
    setFormError(null);
    onClose();
  };

  const onSubmit = handleSubmit(({ temporaryPassword }) => {
    if (!user) return;
    resetPassword.mutate(
      { id: user.id, temporaryPassword },
      { onSuccess: close, onError: (error) => setFormError(applyApiErrors(error, setError, ["temporaryPassword"])) },
    );
  });

  return (
    <Dialog
      open={user !== null}
      onClose={close}
      title={`Reset password for ${user?.fullName ?? ""}`}
      description="They will be logged out everywhere and must choose a new password at next login. This also unlocks a locked account."
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" form="reset-password-form" disabled={resetPassword.isPending}>
            {resetPassword.isPending ? "Resetting…" : "Reset password"}
          </Button>
        </>
      }
    >
      <form id="reset-password-form" onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {formError && <Alert tone="critical" title="Not reset">{formError}</Alert>}
        <Field
          label="Temporary password"
          htmlFor="resetTemporaryPassword"
          required
          hint="At least 10 characters, with a letter and a number. Give it to the user in person."
          error={errors.temporaryPassword?.message}
        >
          <Input id="resetTemporaryPassword" type="text" autoComplete="off" className="max-w-72" invalid={!!errors.temporaryPassword} {...register("temporaryPassword")} />
        </Field>
      </form>
    </Dialog>
  );
}
