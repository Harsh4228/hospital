import type { Metadata } from "next";
import { Suspense } from "react";
import { VisitorPassesPage } from "@/features/frontdesk";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Visitor passes" };

async function Passes({ searchParams }: { searchParams: PageProps<"/frontdesk/visitors">["searchParams"] }) {
  const { patient } = await searchParams;
  return <VisitorPassesPage patientId={typeof patient === "string" && patient ? patient : undefined} />;
}

// ?patient= opens the issue dialog for that patient (from the enquiry desk).
export default function Page(props: PageProps<"/frontdesk/visitors">) {
  return (
    <RequirePermission permission="frontdesk.visitors.manage">
      <Suspense fallback={<PageSkeleton />}>
        <Passes searchParams={props.searchParams} />
      </Suspense>
    </RequirePermission>
  );
}
