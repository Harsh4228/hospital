import type { Metadata } from "next";
import { MortuaryCasesPage } from "@/features/mortuary";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Body register" };

export default function Page() {
  return (
    <RequirePermission permission="mortuary.read">
      <MortuaryCasesPage />
    </RequirePermission>
  );
}
