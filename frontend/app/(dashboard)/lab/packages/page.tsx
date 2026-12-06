import type { Metadata } from "next";
import { PackagesMasterPage } from "@/features/lab";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Lab packages" };

export default function Page() {
  return (
    <RequirePermission permission="lab.read">
      <PackagesMasterPage />
    </RequirePermission>
  );
}
