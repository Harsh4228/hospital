import type { Metadata } from "next";
import { Suspense } from "react";
import { PurchaseDetailPage } from "@/features/inventory";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Goods received note" };

// The id is only known at request time, so it is read inside Suspense.
async function Detail({ params }: { params: PageProps<"/inventory/purchases/[id]">["params"] }) {
  const { id } = await params;
  return <PurchaseDetailPage purchaseId={id} />;
}

export default function Page({ params }: PageProps<"/inventory/purchases/[id]">) {
  return (
    <RequirePermission permission="inventory.read">
      <Suspense fallback={<PageSkeleton />}>
        <Detail params={params} />
      </Suspense>
    </RequirePermission>
  );
}
