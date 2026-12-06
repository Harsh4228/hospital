import type { Metadata } from "next";
import { CredentialsPage } from "@/features/hr";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Credentials" };

export default function Page() {
  return (
    <RequirePermission permission="hr.read">
      <CredentialsPage />
    </RequirePermission>
  );
}
