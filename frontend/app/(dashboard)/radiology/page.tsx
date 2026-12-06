import type { Metadata } from "next";
import { RadiologyWorklistPage } from "@/features/radiology";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Radiology" };

export default function Page() {
  return (
    <RequirePermission permission="radiology.read">
      <RadiologyWorklistPage />
    </RequirePermission>
  );
}
