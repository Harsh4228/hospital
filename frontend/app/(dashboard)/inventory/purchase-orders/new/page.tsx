import type { Metadata } from "next";
import { Suspense } from "react";
import { PurchaseOrderFormPage } from "@/features/inventory";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Purchase order" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

// ?id=... edits that draft; without it a new order is drafted. Known only at request time.
async function Form({ searchParams }: { searchParams: SearchParams }) {
  const { id } = await searchParams;
  return <PurchaseOrderFormPage orderId={typeof id === "string" && id ? id : undefined} />;
}

export default function Page({ searchParams }: { searchParams: SearchParams }) {
  return (
    <RequirePermission permission="inventory.po.manage">
      <Suspense fallback={<PageSkeleton />}>
        <Form searchParams={searchParams} />
      </Suspense>
    </RequirePermission>
  );
}
