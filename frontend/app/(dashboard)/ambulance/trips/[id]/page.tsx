import type { Metadata } from "next";
import { Suspense } from "react";
import { AmbulanceTripDetailPage } from "@/features/ambulance";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Ambulance trip" };

type Params = Promise<{ id: string }>;

async function Detail({ params }: { params: Params }) {
  const { id } = await params;
  return <AmbulanceTripDetailPage tripId={id} />;
}

export default function Page({ params }: { params: Params }) {
  return (
    <RequirePermission permission="ambulance.read">
      <Suspense fallback={<PageSkeleton />}>
        <Detail params={params} />
      </Suspense>
    </RequirePermission>
  );
}
