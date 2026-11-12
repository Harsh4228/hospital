import type { Metadata } from "next";
import { Suspense } from "react";
import { SaleDetailPage } from "@/features/pharmacy";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Pharmacy invoice" };

// The id is only known at request time, so it is read inside Suspense.
async function Sale({ params }: { params: PageProps<"/pharmacy/sales/[id]">["params"] }) {
  const { id } = await params;
  return <SaleDetailPage saleId={id} />;
}

export default function Page({ params }: PageProps<"/pharmacy/sales/[id]">) {
  return (
    <RequirePermission permission="pharmacy.read">
      <Suspense fallback={<PageSkeleton />}>
        <Sale params={params} />
      </Suspense>
    </RequirePermission>
  );
}
