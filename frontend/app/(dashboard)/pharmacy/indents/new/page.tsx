import type { Metadata } from "next";
import { Suspense } from "react";
import { NewIndentPage } from "@/features/pharmacy";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Order medicines" };

// Started from an admission (?admissionId=...). The search params are only known at request time.
async function NewIndent({ searchParams }: { searchParams: PageProps<"/pharmacy/indents/new">["searchParams"] }) {
  const { admissionId } = await searchParams;
  return <NewIndentPage admissionId={typeof admissionId === "string" && admissionId ? admissionId : undefined} />;
}

export default function Page({ searchParams }: PageProps<"/pharmacy/indents/new">) {
  return (
    <RequirePermission permission="pharmacy.indents.create">
      <Suspense fallback={<PageSkeleton />}>
        <NewIndent searchParams={searchParams} />
      </Suspense>
    </RequirePermission>
  );
}
