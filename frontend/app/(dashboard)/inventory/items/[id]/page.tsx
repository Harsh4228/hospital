import type { Metadata } from "next";
import { Suspense } from "react";
import { ItemDetailPage } from "@/features/inventory";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Store item" };

// The id is only known at request time, so it is read inside Suspense.
async function Detail({ params }: { params: PageProps<"/inventory/items/[id]">["params"] }) {
  const { id } = await params;
  return <ItemDetailPage itemId={id} />;
}

export default function Page({ params }: PageProps<"/inventory/items/[id]">) {
  return (
    <RequirePermission permission="inventory.read">
      <Suspense fallback={<PageSkeleton />}>
        <Detail params={params} />
      </Suspense>
    </RequirePermission>
  );
}
