import type { Metadata } from "next";
import { Suspense } from "react";
import { SupplierReturnDetailPage } from "@/features/pharmacy";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Return to supplier" };

// The id is only known at request time, so it is read inside Suspense.
async function SupplierReturn({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SupplierReturnDetailPage returnId={id} />;
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <RequirePermission permission="pharmacy.read">
      <Suspense fallback={<PageSkeleton />}>
        <SupplierReturn params={params} />
      </Suspense>
    </RequirePermission>
  );
}
