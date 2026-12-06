import type { Metadata } from "next";
import { ChecklistsPage } from "@/features/housekeeping";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Cleaning checklists" };

export default function Page() {
  return (
    <RequirePermission permission="housekeeping.read">
      <ChecklistsPage />
    </RequirePermission>
  );
}
