import type { Metadata } from "next";
import { Suspense } from "react";
import { PrescriptionPrintPage } from "@/features/opd";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Print Prescription" };

async function Print({ params }: { params: PageProps<"/opd/visits/[id]/print">["params"] }) {
  const { id } = await params;
  return <PrescriptionPrintPage visitId={id} />;
}

export default function Page({ params }: PageProps<"/opd/visits/[id]/print">) {
  return (
    <RequirePermission permission="opd.read">
      <Suspense fallback={<PageSkeleton variant="patient" />}>
        <Print params={params} />
      </Suspense>
    </RequirePermission>
  );
}

