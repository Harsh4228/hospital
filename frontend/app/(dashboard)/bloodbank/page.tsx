import type { Metadata } from "next";
import { BloodStockPage } from "@/features/bloodbank";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Blood stock" };

export default function Page() {
  return (
    <RequirePermission permission="bloodbank.read">
      <BloodStockPage />
    </RequirePermission>
  );
}
