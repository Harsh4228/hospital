import type { Metadata } from "next";
import { OutboxPage } from "@/features/notifications";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Messages to patients" };

export default function Page() {
  return (
    <RequirePermission permission="notifications.outbound.read">
      <OutboxPage />
    </RequirePermission>
  );
}
