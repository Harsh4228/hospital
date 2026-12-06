import type { Metadata } from "next";
import { Suspense } from "react";
import { MergePatientsPage } from "@/features/patients";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Merge patient records" };

async function Merge({ searchParams }: { searchParams: PageProps<"/patients/merge">["searchParams"] }) {
  const { keep, merge } = await searchParams;
  return <MergePatientsPage keepId={String(keep ?? "")} mergeId={String(merge ?? "")} />;
}

export default function Page({ searchParams }: PageProps<"/patients/merge">) {
  return (
    <RequirePermission permission="patients.merge">
      <Suspense fallback={<PageSkeleton />}>
        <Merge searchParams={searchParams} />
      </Suspense>
    </RequirePermission>
  );
}
