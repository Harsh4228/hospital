import type { Metadata } from "next";
import { Suspense } from "react";
import { LedgerStatementPage } from "@/features/accounts";
import { RequirePermission } from "@/shared/components/require-permission";
import { PageSkeleton } from "@/shared/components/skeleton";

export const metadata: Metadata = { title: "Ledger statement" };

async function Statement({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LedgerStatementPage ledgerId={id} />;
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <RequirePermission permission="accounts.read">
      <Suspense fallback={<PageSkeleton />}>
        <Statement params={params} />
      </Suspense>
    </RequirePermission>
  );
}
