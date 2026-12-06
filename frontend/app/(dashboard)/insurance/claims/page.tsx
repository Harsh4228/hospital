import type { Metadata } from "next";
import { ClaimsPage } from "@/features/insurance";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Insurance claims" };

export default function Page() {
  return (
    <RequirePermission permission="insurance.read">
      <ClaimsPage />
    </RequirePermission>
  );
}
