import type { Metadata } from "next";
import { Suspense } from "react";
import { PayrollRunPage } from "@/features/hr";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Payroll run" };

async function Detail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PayrollRunPage runId={id} />;
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <RequirePermission permission="hr.payroll.read">
      <Suspense fallback={<PageSkeleton />}>
        <Detail params={params} />
      </Suspense>
    </RequirePermission>
  );
}
