import type { Metadata } from "next";
import { KitchenPage } from "@/features/diet";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Kitchen meals" };

export default function Page() {
  return (
    <RequirePermission permission="diet.read">
      <KitchenPage />
    </RequirePermission>
  );
}
