import type { Metadata } from "next";
import { Suspense } from "react";
import { DialysisDetailPage } from "@/features/specialty";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Dialysis session" };

async function Detail({ params }: { params: PageProps<"/specialty/dialysis/[id]">["params"] }) {
  const { id } = await params;
  return <DialysisDetailPage sessionId={id} />;
}

export default function Page({ params }: PageProps<"/specialty/dialysis/[id]">) {
  return (
    <RequirePermission permission="specialty.read">
      <Suspense fallback={<PageSkeleton variant="patient" />}>
        <Detail params={params} />
      </Suspense>
    </RequirePermission>
  );
}
