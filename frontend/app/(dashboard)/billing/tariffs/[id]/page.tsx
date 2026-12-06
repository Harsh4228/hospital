import type { Metadata } from "next";
import { Suspense } from "react";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";
import { TariffRates } from "./tariff-rates";

export const metadata: Metadata = { title: "Tariff" };

async function Detail({ params }: { params: PageProps<"/billing/tariffs/[id]">["params"] }) {
  const { id } = await params;
  return <TariffRates id={id} />;
}

export default function Page({ params }: PageProps<"/billing/tariffs/[id]">) {
  return (
    <RequirePermission permission="billing.read">
      <Suspense fallback={<PageSkeleton />}>
        <Detail params={params} />
      </Suspense>
    </RequirePermission>
  );
}
