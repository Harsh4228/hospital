import type { Metadata } from "next";
import { Suspense } from "react";
import { OrderDetailPage } from "@/features/lab";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Lab Order Details" };

async function Detail({ params }: { params: PageProps<"/lab/orders/[id]">["params"] }) {
  const { id } = await params;
  return <OrderDetailPage orderId={id} />;
}

export default function Page({ params }: PageProps<"/lab/orders/[id]">) {
  return (
    <RequirePermission permission="lab.read">
      <Suspense fallback={<PageSkeleton variant="patient" />}>
        <Detail params={params} />
      </Suspense>
    </RequirePermission>
  );
}

