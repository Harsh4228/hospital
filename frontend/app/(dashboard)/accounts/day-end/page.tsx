import type { Metadata } from "next";
import { DayEndPage } from "@/features/accounts";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Day-end posting" };

export default function Page() {
  return (
    <RequirePermission permission="accounts.read">
      <DayEndPage />
    </RequirePermission>
  );
}
