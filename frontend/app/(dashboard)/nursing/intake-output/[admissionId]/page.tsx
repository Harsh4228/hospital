import type { Metadata } from "next";
import { Suspense } from "react";
import { IntakeOutputPage } from "@/features/nursing";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";
import { AdmissionPatientBanner } from "../../patient-banner-slot";

export const metadata: Metadata = { title: "Intake and output" };

// The id is only known at request time, so it is read inside Suspense.
async function Chart({ params }: { params: PageProps<"/nursing/intake-output/[admissionId]">["params"] }) {
  const { admissionId } = await params;
  return <IntakeOutputPage admissionId={admissionId} banner={<AdmissionPatientBanner admissionId={admissionId} />} />;
}

export default function Page({ params }: PageProps<"/nursing/intake-output/[admissionId]">) {
  return (
    <RequirePermission permission="nursing.read">
      <Suspense fallback={<PageSkeleton variant="patient" />}>
        <Chart params={params} />
      </Suspense>
    </RequirePermission>
  );
}
