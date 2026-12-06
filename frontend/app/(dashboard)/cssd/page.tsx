import type { Metadata } from "next";
import { SetsBoardPage } from "@/features/cssd";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Instrument sets" };

export default function Page() {
  return (
    <RequirePermission permission="cssd.read">
      <SetsBoardPage />
    </RequirePermission>
  );
}
