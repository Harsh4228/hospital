import type { Metadata } from "next";
import { ReturnsPage } from "@/features/pharmacy";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Medicine returns" };

export default function Page() {
  return (
    <RequirePermission permission="pharmacy.returns.create">
      <ReturnsPage />
    </RequirePermission>
  );
}
