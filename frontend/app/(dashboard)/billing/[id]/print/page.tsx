import type { Metadata } from "next";
import { Suspense } from "react";
import { BillPrintPage } from "@/features/billing";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Print bill" };

async function Print({ params }: { params: PageProps<"/billing/[id]/print">["params"] }) {
  const { id } = await params;
  return <BillPrintPage billId={id} />;
}

export default function Page({ params }: PageProps<"/billing/[id]/print">) {
  return (
    <RequirePermission permission="billing.read">
      <Suspense fallback={<PageSkeleton />}>
        <Print params={params} />
      </Suspense>
    </RequirePermission>
  );
}
