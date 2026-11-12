import type { Metadata } from "next";
import { Suspense } from "react";
import { DischargeSummaryPrintPage } from "@/features/ipd";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Discharge summary" };

async function Print({ params }: { params: PageProps<"/ipd/[id]/summary/print">["params"] }) {
  const { id } = await params;
  return <DischargeSummaryPrintPage id={id} />;
}

export default function Page({ params }: PageProps<"/ipd/[id]/summary/print">) {
  return (
    <RequirePermission permission="ipd.read">
      <Suspense fallback={<PageSkeleton />}>
        <Print params={params} />
      </Suspense>
    </RequirePermission>
  );
}
