import type { Metadata } from "next";
import { Suspense } from "react";
import { ReceiptPrintPage } from "@/features/billing";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Print receipt" };

async function Print({ params }: { params: PageProps<"/billing/payments/[id]/print">["params"] }) {
  const { id } = await params;
  return <ReceiptPrintPage paymentId={id} />;
}

export default function Page({ params }: PageProps<"/billing/payments/[id]/print">) {
  return (
    <RequirePermission permission="billing.read">
      <Suspense fallback={<PageSkeleton />}>
        <Print params={params} />
      </Suspense>
    </RequirePermission>
  );
}
