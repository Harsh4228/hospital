import type { Metadata } from "next";
import { AssetsPage } from "@/features/assets";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Asset register" };

export default function Page() {
  return (
    <RequirePermission permission="assets.read">
      <AssetsPage />
    </RequirePermission>
  );
}
