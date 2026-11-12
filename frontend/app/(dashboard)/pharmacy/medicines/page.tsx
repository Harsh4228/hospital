import type { Metadata } from "next";
import { MedicinesPage } from "@/features/pharmacy";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Medicines" };

export default function Page() {
  return (
    <RequirePermission permission="pharmacy.read">
      <MedicinesPage />
    </RequirePermission>
  );
}
