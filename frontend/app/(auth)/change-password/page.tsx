import type { Metadata } from "next";
import { ChangePasswordForm } from "@/features/auth";

export const metadata: Metadata = { title: "Change password" };

export default function ChangePasswordPage() {
  return (
    <>
      <h1 className="mb-6 text-page-title">Change password</h1>
      <ChangePasswordForm />
    </>
  );
}
