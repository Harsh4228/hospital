import type { Metadata } from "next";
import { Suspense } from "react";
import { SaleReturnPage } from "@/features/pharmacy";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Return medicines" };

async function SaleReturn({ params }: { params: PageProps<"/pharmacy/sales/[id]/return">["params"] }) {
  const { id } = await params;
  return <SaleReturnPage saleId={id} />;
}

export default function Page({ params }: PageProps<"/pharmacy/sales/[id]/return">) {
  return (
    <RequirePermission permission="pharmacy.returns.create">
      <Suspense fallback={<PageSkeleton />}>
        <SaleReturn params={params} />
      </Suspense>
    </RequirePermission>
  );
}
