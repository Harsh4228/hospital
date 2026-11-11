import type { Metadata } from "next";
import { TestsMasterPage } from "@/features/lab";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Lab Test Master" };

export default function Page() {
  return (
    <RequirePermission permission="lab.tests.manage">
      <TestsMasterPage />
    </RequirePermission>
  );
}

