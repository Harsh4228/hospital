import type { Metadata } from "next";
import { Suspense } from "react";
import { LabReportPrintPage } from "@/features/lab";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Laboratory Investigation Report" };

async function PrintDetail({ params }: { params: PageProps<"/lab/orders/[id]/report">["params"] }) {
  const { id } = await params;
  return <LabReportPrintPage orderId={id} />;
}

export default function Page({ params }: PageProps<"/lab/orders/[id]/report">) {
  return (
    <RequirePermission permission="lab.read">
      <Suspense fallback={<PageSkeleton variant="patient" />}>
        <PrintDetail params={params} />
      </Suspense>
    </RequirePermission>
  );
}

