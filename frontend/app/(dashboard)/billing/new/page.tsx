import type { Metadata } from "next";
import { Suspense } from "react";
import { NewBillPage } from "@/features/billing";
import { PatientHeader } from "@/features/patients";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "New bill" };

// Started from a patient's record (?patientId=...) the bill opens under their banner; otherwise
// the patient is chosen on the page. The search params are only known at request time.
async function NewBill({ searchParams }: { searchParams: PageProps<"/billing/new">["searchParams"] }) {
  const { patientId } = await searchParams;
  const id = typeof patientId === "string" && patientId ? patientId : undefined;
  return <NewBillPage patientId={id} patientHeader={id ? <PatientHeader patientId={id} /> : undefined} />;
}

export default function Page({ searchParams }: PageProps<"/billing/new">) {
  return (
    <RequirePermission permission="billing.bills.create">
      <Suspense fallback={<PageSkeleton />}>
        <NewBill searchParams={searchParams} />
      </Suspense>
    </RequirePermission>
  );
}
