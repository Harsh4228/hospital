import type { Metadata } from "next";
import { Suspense } from "react";
import { BillDetailPage } from "@/features/billing";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Bill" };

// The id is only known at request time, so it is read inside Suspense.
async function Detail({ params }: { params: PageProps<"/billing/[id]">["params"] }) {
  const { id } = await params;
  return <BillDetailPage billId={id} />;
}

export default function Page({ params }: PageProps<"/billing/[id]">) {
  return (
    <RequirePermission permission="billing.read">
      <Suspense fallback={<PageSkeleton />}>
        <Detail params={params} />
      </Suspense>
    </RequirePermission>
  );
}
