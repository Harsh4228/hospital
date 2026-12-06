import type { Metadata } from "next";
import { SpecialtyPage } from "@/features/specialty";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Specialty clinics" };

export default function Page() {
  return (
    <RequirePermission permission="specialty.read">
      <SpecialtyPage />
    </RequirePermission>
  );
}
