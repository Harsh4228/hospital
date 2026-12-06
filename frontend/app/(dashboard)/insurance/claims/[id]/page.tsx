import type { Metadata } from "next";
import { Suspense } from "react";
import { ClaimDetailPage } from "@/features/insurance";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Insurance claim" };

async function Detail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ClaimDetailPage claimId={id} />;
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <RequirePermission permission="insurance.read">
      <Suspense fallback={<PageSkeleton variant="patient" />}>
        <Detail params={params} />
      </Suspense>
    </RequirePermission>
  );
}
