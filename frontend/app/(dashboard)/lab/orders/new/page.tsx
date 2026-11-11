import type { Metadata } from "next";
import { WalkInOrderPage } from "@/features/lab";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "New Walk-in Lab Order" };

export default function Page() {
  return (
    <RequirePermission permission="lab.orders.create">
      <WalkInOrderPage />
    </RequirePermission>
  );
}

