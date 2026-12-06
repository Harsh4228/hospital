import type { Metadata } from "next";
import { PayersPage } from "@/features/insurance";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Insurers and TPAs" };

export default function Page() {
  return (
    <RequirePermission permission="insurance.read">
      <PayersPage />
    </RequirePermission>
  );
}
