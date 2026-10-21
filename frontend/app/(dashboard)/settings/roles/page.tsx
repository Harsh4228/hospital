import type { Metadata } from "next";
import { RolesPage } from "@/features/auth";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Roles and permissions" };

export default function Page() {
  return (
    <RequirePermission permission="roles.read">
      <RolesPage />
    </RequirePermission>
  );
}
