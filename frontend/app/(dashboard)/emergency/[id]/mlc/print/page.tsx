import type { Metadata } from "next";
import { Suspense } from "react";
import { MlcPrintPage } from "@/features/emergency";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Print MLC intimation" };

async function Print({ params }: { params: PageProps<"/emergency/[id]/mlc/print">["params"] }) {
  const { id } = await params;
  return <MlcPrintPage caseId={id} />;
}

export default function Page({ params }: PageProps<"/emergency/[id]/mlc/print">) {
  return (
    <RequirePermission permission="emergency.mlc.read">
      <Suspense fallback={<PageSkeleton />}>
        <Print params={params} />
      </Suspense>
    </RequirePermission>
  );
}
