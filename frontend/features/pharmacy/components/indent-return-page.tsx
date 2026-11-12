"use client";

import Link from "next/link";
import { Alert } from "@/shared/components/alert";
import { buttonClass } from "@/shared/components/button";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/skeleton";
import { useIndent, useSale } from "../hooks/use-pharmacy";
import type { PharmacyIndentDetail } from "../types";
import { IndentPatient } from "./indent-patient";
import { ReturnForm } from "./sale-return-page";

// Medicines the ward sends back. Each line can return at most what was given on it; unexpired
// stock goes back on the shelf, and while the stay is open the amount comes off the running bill.
export function IndentReturnPage({ indentId }: { indentId: string }) {
  const indent = useIndent(indentId);
  if (indent.isError) {
    return (
      <Alert tone="critical" title="Indent could not load">
        {indent.error.message}
      </Alert>
    );
  }
  if (!indent.data) return <PageSkeleton variant="patient" />;
  if (!indent.data.saleId) {
    return (
      <Alert tone="warning" title="Nothing to return">
        Indent {indent.data.indentNumber} has not been dispensed.
      </Alert>
    );
  }
  return <WardReturn indent={indent.data} saleId={indent.data.saleId} />;
}

function WardReturn({ indent, saleId }: { indent: PharmacyIndentDetail; saleId: string }) {
  const sale = useSale(saleId);
  return (
    <div className="flex flex-col gap-6">
      <IndentPatient patient={indent} />
      <PageHeader
        title={`Ward return on ${indent.indentNumber}`}
        description={`Medicines ${indent.wardName} sends back`}
        actions={
          <Link href={`/pharmacy/indents/${indent.id}`} className={buttonClass("secondary")}>
            Open the indent
          </Link>
        }
      />
      {sale.isError ? (
        <Alert tone="critical" title="Sale could not load">
          {sale.error.message}
        </Alert>
      ) : !sale.data ? (
        <PageSkeleton />
      ) : (
        <ReturnForm sale={sale.data} doneHref={`/pharmacy/indents/${indent.id}`} ward />
      )}
    </div>
  );
}
