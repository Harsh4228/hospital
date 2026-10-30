import type { Metadata } from "next";
import { Suspense } from "react";
import { BookAppointmentPage } from "@/features/appointments";
import { PatientHeader } from "@/features/patients";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Book appointment" };

// Started from a patient's record (?patientId=...) the booking opens under their banner; otherwise
// the patient is chosen on the page. The search params are only known at request time.
async function Booking({ searchParams }: { searchParams: PageProps<"/appointments/new">["searchParams"] }) {
  const { patientId } = await searchParams;
  const id = typeof patientId === "string" && patientId ? patientId : undefined;
  return <BookAppointmentPage patientId={id} patientHeader={id ? <PatientHeader patientId={id} /> : undefined} />;
}

export default function Page({ searchParams }: PageProps<"/appointments/new">) {
  return (
    <RequirePermission permission="appointments.book">
      <Suspense fallback={<PageSkeleton />}>
        <Booking searchParams={searchParams} />
      </Suspense>
    </RequirePermission>
  );
}
