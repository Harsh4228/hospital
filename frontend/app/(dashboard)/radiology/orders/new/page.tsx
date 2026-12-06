import type { Metadata } from "next";
import { NewRadiologyOrderPage } from "@/features/radiology";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Order imaging" };

export default function Page() {
  return (
    <RequirePermission permission="radiology.orders.create">
      <NewRadiologyOrderPage />
    </RequirePermission>
  );
}
