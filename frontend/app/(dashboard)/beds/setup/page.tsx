import type { Metadata } from "next";
import { BedSetupPage } from "@/features/beds";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Bed setup" };

export default function Page() {
  return (
    <RequirePermission permission="beds.manage">
      <BedSetupPage />
    </RequirePermission>
  );
}
