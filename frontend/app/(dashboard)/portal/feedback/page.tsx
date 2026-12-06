import type { Metadata } from "next";
import { FeedbackPage } from "@/features/portal";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Portal feedback" };

export default function Page() {
  return (
    <RequirePermission permission="portal.feedback.read">
      <FeedbackPage />
    </RequirePermission>
  );
}
