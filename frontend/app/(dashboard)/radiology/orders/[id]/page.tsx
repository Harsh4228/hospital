import type { Metadata } from "next";
import { Suspense } from "react";
import { RadiologyOrderPage } from "@/features/radiology";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Imaging order" };

async function Detail({ params }: { params: PageProps<"/radiology/orders/[id]">["params"] }) {
  const { id } = await params;
  return <RadiologyOrderPage orderId={id} />;
}

export default function Page({ params }: PageProps<"/radiology/orders/[id]">) {
  return (
    <RequirePermission permission="radiology.read">
      <Suspense fallback={<PageSkeleton variant="patient" />}>
        <Detail params={params} />
      </Suspense>
    </RequirePermission>
  );
}
