import type { Metadata } from "next";
import { LabWorklistPage } from "@/features/lab";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Laboratory" };

export default function Page() {
  return (
    <RequirePermission permission="lab.read">
      <LabWorklistPage />
    </RequirePermission>
  );
}

