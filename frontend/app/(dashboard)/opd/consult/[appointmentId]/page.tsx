import type { Metadata } from "next";
import { Suspense } from "react";
import { ConsultStartPage } from "@/features/opd";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Consultation" };

async function Start({ params }: { params: PageProps<"/opd/consult/[appointmentId]">["params"] }) {
  const { appointmentId } = await params;
  return <ConsultStartPage appointmentId={appointmentId} />;
}

export default function Page({ params }: PageProps<"/opd/consult/[appointmentId]">) {
  return (
    <RequirePermission permission="opd.consult">
      <Suspense fallback={<PageSkeleton variant="patient" />}>
        <Start params={params} />
      </Suspense>
    </RequirePermission>
  );
}

