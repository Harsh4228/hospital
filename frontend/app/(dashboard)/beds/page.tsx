import type { Metadata } from "next";
import { BedBoardPage } from "@/features/beds";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Bed board" };

export default function Page() {
  return (
    <RequirePermission permission="beds.read">
      <BedBoardPage />
    </RequirePermission>
  );
}
