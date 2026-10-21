import type { Metadata } from "next";
import { LoginForm } from "@/features/auth";

export const metadata: Metadata = { title: "Log in" };

export default function LoginPage() {
  return (
    <>
      <h1 className="mb-1 text-page-title">Log in</h1>
      <p className="mb-6 text-ink-muted">Use your work email and password.</p>
      <LoginForm />
    </>
  );
}
