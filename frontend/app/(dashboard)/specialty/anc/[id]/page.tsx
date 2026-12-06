import type { Metadata } from "next";
import { Suspense } from "react";
import { PregnancyDetailPage } from "@/features/specialty";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Antenatal care" };

async function Detail({ params }: { params: PageProps<"/specialty/anc/[id]">["params"] }) {
  const { id } = await params;
  return <PregnancyDetailPage pregnancyId={id} />;
}

export default function Page({ params }: PageProps<"/specialty/anc/[id]">) {
  return (
    <RequirePermission permission="specialty.read">
      <Suspense fallback={<PageSkeleton variant="patient" />}>
        <Detail params={params} />
      </Suspense>
    </RequirePermission>
  );
}
