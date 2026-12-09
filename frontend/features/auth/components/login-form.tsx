"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Field, Input } from "@/shared/components/field";
import { ApiError } from "@/shared/lib/api-client";
import { useLogin } from "../hooks/use-auth";
import { loginSchema, type LoginValues } from "../schemas/auth-schemas";

// Only same-app paths, so a crafted link cannot send staff to another site after login.
function safeNextPath() {
  const next = new URLSearchParams(window.location.search).get("next");
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
}

const noSubscribe = () => () => {};

// Why the user landed here, read on the client only (the server render shows no message).
function loggedOutReason() {
  const reason = new URLSearchParams(window.location.search).get("reason");
  if (reason === "idle") return "You were logged out after a period of inactivity.";
  if (reason === "expired") return "Your session has ended. Log in again.";
  return null;
}

export function LoginForm() {
  const router = useRouter();
  const login = useLogin();
  const reason = useSyncExternalStore(noSubscribe, loggedOutReason, () => null);
  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<LoginValues>({ resolver: zodResolver(loginSchema) });

  // TEST ONLY. On in local dev; in a deployed build it stays off unless NEXT_PUBLIC_TEST_AUTOFILL=true
  // is set for that deployment. A link like /login#email=a@b.c&password=... fills the form, for the
  // demo login sheet. The part after "#" is never sent to a server; it is removed from the address bar at once.
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_TEST_AUTOFILL !== "true") return;
    const params = new URLSearchParams(window.location.hash.slice(1));
    const email = params.get("email");
    const password = params.get("password");
    if (!email && !password) return;
    if (email) setValue("email", email);
    if (password) setValue("password", password);
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }, [setValue]);

  const onSubmit = handleSubmit((values) => {
    login.mutate(values, { onSuccess: () => router.replace(safeNextPath()) });
  });

  const errorMessage =
    login.error instanceof ApiError ? login.error.message : login.error ? "The server could not be reached. Try again." : null;

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {reason && !errorMessage && <Alert tone="info" title={reason} />}
      {errorMessage && <Alert tone="critical" title="Could not log in">{errorMessage}</Alert>}

      <Field label="Work email" htmlFor="email" error={errors.email?.message}>
        <Input id="email" type="email" autoComplete="username" autoFocus invalid={!!errors.email} {...register("email")} />
      </Field>
      <Field label="Password" htmlFor="password" error={errors.password?.message}>
        <Input id="password" type="password" autoComplete="current-password" invalid={!!errors.password} {...register("password")} />
      </Field>

      <Button type="submit" disabled={login.isPending} className="mt-2 w-full">
        {login.isPending ? "Logging in…" : "Log in"}
      </Button>
      <p className="text-caption text-ink-muted">Forgot your password? Ask your hospital admin to reset it.</p>
    </form>
  );
}
