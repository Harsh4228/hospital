import type { Metadata } from "next";
import { UsersPage } from "@/features/auth";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Users" };

export default function Page() {
  return (
    <RequirePermission permission="users.read">
      <UsersPage />
    </RequirePermission>
  );
}
