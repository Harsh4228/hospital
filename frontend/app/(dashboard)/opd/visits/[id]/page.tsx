import type { Metadata } from "next";
import { Suspense } from "react";
import { VisitDetailPage } from "@/features/opd";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "OPD Consultation" };

async function Detail({ params }: { params: PageProps<"/opd/visits/[id]">["params"] }) {
  const { id } = await params;
  return <VisitDetailPage visitId={id} />;
}

export default function Page({ params }: PageProps<"/opd/visits/[id]">) {
  return (
    <RequirePermission permission="opd.read">
      <Suspense fallback={<PageSkeleton variant="patient" />}>
        <Detail params={params} />
      </Suspense>
    </RequirePermission>
  );
}

