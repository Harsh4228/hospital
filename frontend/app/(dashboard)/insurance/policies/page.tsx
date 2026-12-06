import type { Metadata } from "next";
import { Suspense } from "react";
import { PoliciesPage } from "@/features/insurance";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Patient policies" };

async function Policies({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { patientId } = await searchParams;
  return <PoliciesPage patientId={typeof patientId === "string" ? patientId : undefined} />;
}

// Open with ?patientId= to go straight to one patient's policies.
export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <RequirePermission permission="insurance.read">
      <Suspense fallback={<PageSkeleton />}>
        <Policies searchParams={searchParams} />
      </Suspense>
    </RequirePermission>
  );
}
