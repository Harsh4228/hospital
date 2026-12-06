import type { Metadata } from "next";
import { DonorsPage } from "@/features/bloodbank";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Blood donors" };

export default function Page() {
  return (
    <RequirePermission permission="bloodbank.read">
      <DonorsPage />
    </RequirePermission>
  );
}
