"use client";

import { useState } from "react";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input } from "@/shared/components/field";
import { ApiError } from "@/shared/lib/api-client";
import { useResetPassword } from "../hooks/use-auth";
import { resetPasswordSchema } from "../schemas/auth-schemas";
import type { User } from "../types";
import { TemporaryPasswordNotice } from "./temporary-password-notice";

// Reset to a temporary password: generated (default) or typed by the admin.
export function ResetPasswordDialog({ user, onClose }: { user: User | null; onClose: () => void }) {
  const resetPassword = useResetPassword();
  const [ownPassword, setOwnPassword] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [generated, setGenerated] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const close = () => {
    setOwnPassword("");
    setProblem(null);
    setGenerated(null);
    setDone(false);
    resetPassword.reset();
    onClose();
  };

  const submit = () => {
    if (!user) return;
    const parsed = resetPasswordSchema.safeParse({ temporaryPassword: ownPassword });
    if (!parsed.success) return setProblem(parsed.error.issues[0]?.message ?? "Check the password.");
    setProblem(null);
    resetPassword.mutate(
      { id: user.id, temporaryPassword: ownPassword || undefined },
      {
        onSuccess: (result) => {
          setGenerated(result.temporaryPassword ?? null);
          setDone(true);
        },
        onError: (error) => setProblem(error instanceof ApiError ? error.message : "Not reset. Try again."),
      },
    );
  };

  if (user && done) {
    return (
      <Dialog open onClose={close} title="Password reset" footer={<Button onClick={close}>Done</Button>}>
        {generated ? (
          <TemporaryPasswordNotice userName={user.fullName} password={generated} />
        ) : (
          <Alert tone="success" title={`Password reset for ${user.fullName}`}>
            Give them the password you typed. They must choose their own when they log in.
          </Alert>
        )}
      </Dialog>
    );
  }

  return (
    <Dialog
      open={user !== null}
      onClose={close}
      title={`Reset password for ${user?.fullName ?? ""}`}
      description="They are logged out everywhere, a locked account is unlocked, and they must choose a new password at next login."
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={resetPassword.isPending}>
            {resetPassword.isPending ? "Resetting…" : "Reset password"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {problem && <Alert tone="critical" title="Not reset">{problem}</Alert>}
        <Field
          label="Temporary password (optional)"
          htmlFor="resetTemporaryPassword"
          hint="Leave empty to generate one. At least 10 characters, with a letter and a number."
        >
          <Input id="resetTemporaryPassword" type="text" autoComplete="off" className="max-w-72 font-mono" value={ownPassword} onChange={(e) => setOwnPassword(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}
