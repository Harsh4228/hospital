import type { Metadata } from "next";
import { Suspense } from "react";
import { CertificatePrintPage } from "@/features/mortuary";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Print cause of death certificate" };

async function Print({ params }: { params: PageProps<"/mortuary/cases/[id]/certificate">["params"] }) {
  const { id } = await params;
  return <CertificatePrintPage caseId={id} />;
}

export default function Page({ params }: PageProps<"/mortuary/cases/[id]/certificate">) {
  return (
    <RequirePermission permission="mortuary.read">
      <Suspense fallback={<PageSkeleton />}>
        <Print params={params} />
      </Suspense>
    </RequirePermission>
  );
}
