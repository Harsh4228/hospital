import type { Metadata } from "next";
import { IdFormatsPage } from "@/features/settings";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "ID formats" };

export default function Page() {
  return (
    <RequirePermission permission="settings.read">
      <IdFormatsPage />
    </RequirePermission>
  );
}
