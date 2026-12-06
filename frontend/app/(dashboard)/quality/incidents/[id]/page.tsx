import type { Metadata } from "next";
import { Suspense } from "react";
import { IncidentDetailPage } from "@/features/quality";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Incident" };

async function Detail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <IncidentDetailPage incidentId={id} />;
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
