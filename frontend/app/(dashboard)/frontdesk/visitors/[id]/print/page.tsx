import type { Metadata } from "next";
import { Suspense } from "react";
import { PassPrintPage } from "@/features/frontdesk";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Print visitor pass" };

async function Print({ params }: { params: PageProps<"/frontdesk/visitors/[id]/print">["params"] }) {
  const { id } = await params;
  return <PassPrintPage passId={id} />;
}

export default function Page({ params }: PageProps<"/frontdesk/visitors/[id]/print">) {
  return (
    <RequirePermission permission="frontdesk.visitors.manage">
      <Suspense fallback={<PageSkeleton />}>
        <Print params={params} />
      </Suspense>
    </RequirePermission>
  );
}
