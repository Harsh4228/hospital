import type { Metadata } from "next";
import { Suspense } from "react";
import { BloodRequestDetailPage } from "@/features/bloodbank";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Blood request" };

async function Detail({ params }: { params: PageProps<"/bloodbank/requests/[id]">["params"] }) {
  const { id } = await params;
  return <BloodRequestDetailPage requestId={id} />;
}

export default function Page({ params }: PageProps<"/bloodbank/requests/[id]">) {
  return (
    <RequirePermission permission="bloodbank.read">
      <Suspense fallback={<PageSkeleton variant="patient" />}>
        <Detail params={params} />
      </Suspense>
    </RequirePermission>
  );
}
