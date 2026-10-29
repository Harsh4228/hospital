import type { Metadata } from "next";
import { IndentsPage } from "@/features/inventory";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Indents" };

export default function Page() {
  return (
    <RequirePermission permission="inventory.read">
      <IndentsPage />
    </RequirePermission>
  );
}
