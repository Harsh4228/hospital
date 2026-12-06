import type { Metadata } from "next";
import { CyclesPage } from "@/features/cssd";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Sterilisation cycles" };

export default function Page() {
  return (
    <RequirePermission permission="cssd.read">
      <CyclesPage />
    </RequirePermission>
  );
}
