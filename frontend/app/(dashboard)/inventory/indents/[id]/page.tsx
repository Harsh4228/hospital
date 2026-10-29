import type { Metadata } from "next";
import { Suspense } from "react";
import { IndentDetailPage } from "@/features/inventory";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Indent" };

// The id is only known at request time, so it is read inside Suspense.
async function Detail({ params }: { params: PageProps<"/inventory/indents/[id]">["params"] }) {
  const { id } = await params;
  return <IndentDetailPage indentId={id} />;
}

export default function Page({ params }: PageProps<"/inventory/indents/[id]">) {
  return (
    <RequirePermission permission="inventory.read">
      <Suspense fallback={<PageSkeleton />}>
        <Detail params={params} />
      </Suspense>
    </RequirePermission>
  );
}
