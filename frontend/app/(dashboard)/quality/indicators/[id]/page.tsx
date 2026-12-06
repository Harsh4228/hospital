import type { Metadata } from "next";
import { Suspense } from "react";
import { IndicatorDetailPage } from "@/features/quality";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Quality indicator" };

async function Detail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <IndicatorDetailPage indicatorId={id} />;
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <RequirePermission permission="quality.read">
      <Suspense fallback={<PageSkeleton />}>
        <Detail params={params} />
      </Suspense>
    </RequirePermission>
  );
}
