import type { Metadata } from "next";
import { BloodRequestsPage } from "@/features/bloodbank";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Blood requests" };

export default function Page() {
  return (
    <RequirePermission permission="bloodbank.read">
      <BloodRequestsPage />
    </RequirePermission>
  );
}
