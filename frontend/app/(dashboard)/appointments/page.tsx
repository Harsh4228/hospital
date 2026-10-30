import type { Metadata } from "next";
import { QueuePage } from "@/features/appointments";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Appointments" };

export default function Page() {
  return (
    <RequirePermission permission="appointments.read">
      <QueuePage />
    </RequirePermission>
  );
}
