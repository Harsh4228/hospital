import type { Metadata } from "next";
import { AiUsagePage } from "@/features/ai";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "AI usage" };

export default function Page() {
  return (
    <RequirePermission permission="ai.usage.read">
      <AiUsagePage />
    </RequirePermission>
  );
}
