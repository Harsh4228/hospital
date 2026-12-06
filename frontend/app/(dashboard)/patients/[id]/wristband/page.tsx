import type { Metadata } from "next";
import { Suspense } from "react";
import { WristbandPage } from "@/features/patients";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Wristband" };

async function Band({ params }: { params: PageProps<"/patients/[id]/wristband">["params"] }) {
  const { id } = await params;
  return <WristbandPage patientId={id} />;
}

export default function Page({ params }: PageProps<"/patients/[id]/wristband">) {
  return (
    <RequirePermission permission="patients.read">
      <Suspense fallback={<PageSkeleton variant="patient" />}>
        <Band params={params} />
      </Suspense>
    </RequirePermission>
  );
}
