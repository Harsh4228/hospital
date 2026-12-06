import type { Metadata } from "next";
import { Suspense } from "react";
import { MortuaryCaseDetailPage } from "@/features/mortuary";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Mortuary record" };

async function Detail({ params }: { params: PageProps<"/mortuary/cases/[id]">["params"] }) {
  const { id } = await params;
  return <MortuaryCaseDetailPage caseId={id} />;
}

export default function Page({ params }: PageProps<"/mortuary/cases/[id]">) {
  return (
    <RequirePermission permission="mortuary.read">
      <Suspense fallback={<PageSkeleton variant="patient" />}>
        <Detail params={params} />
      </Suspense>
    </RequirePermission>
  );
}
