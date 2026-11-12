import type { Metadata } from "next";
import { BedOccupancyPage } from "@/features/reports";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Bed occupancy" };

export default function Page() {
  return (
    <RequirePermission permission="reports.read">
      <BedOccupancyPage />
    </RequirePermission>
  );
}
