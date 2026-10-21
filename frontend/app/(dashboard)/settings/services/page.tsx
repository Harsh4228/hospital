import type { Metadata } from "next";
import { ServicesPage } from "@/features/settings";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Services and prices" };

export default function Page() {
  return (
    <RequirePermission permission="settings.read">
      <ServicesPage />
    </RequirePermission>
  );
}
