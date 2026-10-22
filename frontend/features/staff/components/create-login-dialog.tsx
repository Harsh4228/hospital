"use client";

import Link from "next/link";
import { useState } from "react";
import { TemporaryPasswordNotice, useRoles } from "@/features/auth";
import { Alert } from "@/shared/components/alert";
import { Button, buttonClass } from "@/shared/components/button";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input, Select } from "@/shared/components/field";
import { ApiError } from "@/shared/lib/api-client";
import { useCreateAccount } from "../hooks/use-staff";
import type { StaffProfile, StaffType } from "../types";

// The role a staff type usually gets, preselected to save a step.
const SUGGESTED_ROLE: Partial<Record<StaffType, string>> = {
  DOCTOR: "doctor",
  NURSE: "nurse",
  PHARMACIST: "pharmacist",
  TECHNICIAN: "lab",
};

// Creates a login account for a staff member and links it, in one step.
export function CreateLoginDialog({ staff, open, onClose }: { staff: StaffProfile; open: boolean; onClose: () => void }) {
  const roles = useRoles(open);
  const create = useCreateAccount(staff.id);
  const suggested = roles.data?.find((r) => r.key === SUGGESTED_ROLE[staff.staffType])?.id ?? "";
  const [email, setEmail] = useState(staff.email ?? "");
  const [roleId, setRoleId] = useState("");
  const [password, setPassword] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [result, setResult] = useState<{ userId: string; password?: string } | null>(null);
  const chosenRole = roleId || suggested;

  const close = () => {
    setProblem(null);
    setResult(null);
    setPassword("");
    create.reset();
    onClose();
  };

  const submit = () => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setProblem("Enter the work email they will log in with.");
    if (!chosenRole) return setProblem("Choose a role.");
    if (password && !(password.length >= 10 && /[A-Za-z]/.test(password) && /\d/.test(password))) {
      return setProblem("The temporary password needs 10+ characters with a letter and a number, or leave it empty.");
    }
    setProblem(null);
    create.mutate(
      { email: email.trim(), roleIds: [chosenRole], temporaryPassword: password || undefined },
      {
        onSuccess: (profile) => setResult({ userId: profile.user?.id ?? "", password: profile.temporaryPassword }),
        onError: (error) => setProblem(error instanceof ApiError ? error.message : "Not created. Try again."),
      },
    );
  };

  if (result) {
    return (
      <Dialog
        open={open}
        onClose={close}
        title="Login created and linked"
        footer={
          <>
            <Link href={`/settings/users/${result.userId}`} className={buttonClass("secondary")}>
              Open login account
            </Link>
            <Button onClick={close}>Done</Button>
          </>
        }
      >
        {result.password ? (
          <TemporaryPasswordNotice userName={staff.fullName} password={result.password} />
        ) : (
          <Alert tone="success" title={`${staff.fullName} can now log in`}>
            Give them the password you typed. They must choose their own at first login.
          </Alert>
        )}
      </Dialog>
    );
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      title={`Create login for ${staff.fullName}`}
      description="Name and phone come from the staff profile. They choose their own password at first login."
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={create.isPending}>
            {create.isPending ? "Creating…" : "Create login"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {problem && <Alert tone="critical" title="Not created">{problem}</Alert>}
        <Field label="Work email" htmlFor="login-email" required hint="Used to log in.">
          <Input id="login-email" type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Role" htmlFor="login-role" required hint="Decides what they can see and do. Add more roles later on their user page.">
          <Select id="login-role" className="max-w-72" value={chosenRole} onChange={(e) => setRoleId(e.target.value)}>
            <option value="">Choose a role</option>
            {roles.data?.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Temporary password (optional)" htmlFor="login-password" hint="Leave empty to generate one.">
          <Input id="login-password" type="text" autoComplete="off" className="max-w-72 font-mono" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}
