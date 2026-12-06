import type { Metadata } from "next";
import { Suspense } from "react";
import { PhysioPlanPage } from "@/features/specialty";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Physiotherapy plan" };

async function Detail({ params }: { params: PageProps<"/specialty/physio/[id]">["params"] }) {
  const { id } = await params;
  return <PhysioPlanPage planId={id} />;
}

export default function Page({ params }: PageProps<"/specialty/physio/[id]">) {
  return (
    <RequirePermission permission="specialty.read">
      <Suspense fallback={<PageSkeleton variant="patient" />}>
        <Detail params={params} />
      </Suspense>
    </RequirePermission>
  );
}
