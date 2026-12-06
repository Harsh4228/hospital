import type { Metadata } from "next";
import { IcuPatientsPage } from "@/features/icu";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "ICU charts" };

export default function Page() {
  return (
    <RequirePermission permission="icu.read">
      <IcuPatientsPage />
    </RequirePermission>
  );
}
