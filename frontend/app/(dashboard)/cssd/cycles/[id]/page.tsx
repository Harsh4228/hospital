import type { Metadata } from "next";
import { Suspense } from "react";
import { CyclePage } from "@/features/cssd";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Sterilisation cycle" };

// The id is only known at request time, so it is read inside Suspense.
async function Cycle({ params }: { params: PageProps<"/cssd/cycles/[id]">["params"] }) {
  const { id } = await params;
  return <CyclePage cycleId={id} />;
}

export default function Page({ params }: PageProps<"/cssd/cycles/[id]">) {
  return (
    <RequirePermission permission="cssd.read">
      <Suspense fallback={<PageSkeleton />}>
        <Cycle params={params} />
      </Suspense>
    </RequirePermission>
  );
}
