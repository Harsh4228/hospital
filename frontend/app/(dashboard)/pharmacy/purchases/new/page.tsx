import type { Metadata } from "next";
import { ReceiveMedicinesPage } from "@/features/pharmacy";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Receive medicines" };

export default function Page() {
  return (
    <RequirePermission permission="pharmacy.purchases.create">
      <ReceiveMedicinesPage />
    </RequirePermission>
  );
}
