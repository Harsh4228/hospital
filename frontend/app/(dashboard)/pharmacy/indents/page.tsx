import type { Metadata } from "next";
import { IndentsPage } from "@/features/pharmacy";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Ward indents" };

export default function Page() {
  return (
    <RequirePermission permission="pharmacy.indents.read">
      <IndentsPage />
    </RequirePermission>
  );
}
