import type { Metadata } from "next";
import { Suspense } from "react";
import { AdmissionDetailPage } from "@/features/ipd";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Inpatient stay" };

// The id is only known at request time, so it is read inside Suspense.
async function Detail({ params }: { params: PageProps<"/ipd/[id]">["params"] }) {
  const { id } = await params;
  return <AdmissionDetailPage id={id} />;
}

export default function Page({ params }: PageProps<"/ipd/[id]">) {
  return (
    <RequirePermission permission="ipd.read">
      <Suspense fallback={<PageSkeleton variant="patient" />}>
        <Detail params={params} />
      </Suspense>
    </RequirePermission>
  );
}
