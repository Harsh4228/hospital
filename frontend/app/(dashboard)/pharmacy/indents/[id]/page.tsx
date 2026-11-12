import type { Metadata } from "next";
import { Suspense } from "react";
import { IndentDetailPage } from "@/features/pharmacy";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Ward indent" };

async function Indent({ params }: { params: PageProps<"/pharmacy/indents/[id]">["params"] }) {
  const { id } = await params;
  return <IndentDetailPage indentId={id} />;
}

export default function Page({ params }: PageProps<"/pharmacy/indents/[id]">) {
  return (
    <RequirePermission permission="pharmacy.indents.read">
      <Suspense fallback={<PageSkeleton />}>
        <Indent params={params} />
      </Suspense>
    </RequirePermission>
  );
}
