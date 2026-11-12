import type { Metadata } from "next";
import { BatchesPage } from "@/features/pharmacy";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Medicine batches" };

export default function Page() {
  return (
    <RequirePermission permission="pharmacy.read">
      <BatchesPage />
    </RequirePermission>
  );
}
