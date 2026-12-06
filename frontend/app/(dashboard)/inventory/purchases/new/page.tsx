import type { Metadata } from "next";
import { Suspense } from "react";
import { ReceiveGoodsPage } from "@/features/inventory";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Receive goods" };

// ?po=... receives against that approved purchase order. Known only at request time.
async function Receive({ searchParams }: { searchParams: PageProps<"/inventory/purchases/new">["searchParams"] }) {
  const { po } = await searchParams;
  return <ReceiveGoodsPage purchaseOrderId={typeof po === "string" && po ? po : undefined} />;
}

export default function Page({ searchParams }: PageProps<"/inventory/purchases/new">) {
  return (
    <RequirePermission permission="inventory.purchases.create">
      <Suspense fallback={<PageSkeleton />}>
        <Receive searchParams={searchParams} />
      </Suspense>
    </RequirePermission>
  );
}
