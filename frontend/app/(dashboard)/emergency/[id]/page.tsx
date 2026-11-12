import type { Metadata } from "next";
import { Suspense } from "react";
import { EmergencyCasePage } from "@/features/emergency";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Emergency case" };

// The id is only known at request time, so it is read inside Suspense.
async function Detail({ params }: { params: PageProps<"/emergency/[id]">["params"] }) {
  const { id } = await params;
  return <EmergencyCasePage caseId={id} />;
}

export default function Page({ params }: PageProps<"/emergency/[id]">) {
  return (
    <RequirePermission permission="emergency.read">
      <Suspense fallback={<PageSkeleton variant="patient" />}>
        <Detail params={params} />
      </Suspense>
    </RequirePermission>
  );
}
