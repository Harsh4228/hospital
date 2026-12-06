import type { Metadata } from "next";
import { DietTypesPage } from "@/features/diet";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Diet types" };

export default function Page() {
  return (
    <RequirePermission permission="diet.read">
      <DietTypesPage />
    </RequirePermission>
  );
}
