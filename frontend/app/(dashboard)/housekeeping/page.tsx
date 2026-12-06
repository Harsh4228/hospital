import type { Metadata } from "next";
import { HousekeepingBoardPage } from "@/features/housekeeping";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Housekeeping" };

export default function Page() {
  return (
    <RequirePermission permission="housekeeping.read">
      <HousekeepingBoardPage />
    </RequirePermission>
  );
}
