import type { Metadata } from "next";
import { Suspense } from "react";
import { IndentReturnPage } from "@/features/pharmacy";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Ward return" };

async function IndentReturn({ params }: { params: PageProps<"/pharmacy/indents/[id]/return">["params"] }) {
  const { id } = await params;
  return <IndentReturnPage indentId={id} />;
}

export default function Page({ params }: PageProps<"/pharmacy/indents/[id]/return">) {
  return (
    <RequirePermission permission="pharmacy.returns.create">
      <Suspense fallback={<PageSkeleton />}>
        <IndentReturn params={params} />
      </Suspense>
    </RequirePermission>
  );
}
