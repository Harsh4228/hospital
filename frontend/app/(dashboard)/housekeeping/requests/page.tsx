import type { Metadata } from "next";
import { CleaningRequestsPage } from "@/features/housekeeping";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Cleaning requests" };

export default function Page() {
  return (
    <RequirePermission permission="housekeeping.read">
      <CleaningRequestsPage />
    </RequirePermission>
  );
}
