import type { Metadata } from "next";
import { MortuaryBoardPage } from "@/features/mortuary";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Mortuary board" };

export default function Page() {
  return (
    <RequirePermission permission="mortuary.read">
      <MortuaryBoardPage />
    </RequirePermission>
  );
}
