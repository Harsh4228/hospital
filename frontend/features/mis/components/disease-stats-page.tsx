"use client";

import { Card } from "@/shared/components/card";
import { DataTable, type Column } from "@/shared/components/data-table";
import { useDiseaseStats } from "../hooks/use-mis";
import type { MisDiseaseRow } from "../types";
import { MisFrame, useMisRange } from "./mis-frame";

export function DiseaseStatsPage() {
  const { range, set } = useMisRange();
  const query = useDiseaseStats(range);
  const d = query.data;
  const columns: Column<MisDiseaseRow>[] = [
    { key: "icd", header: "ICD-10", sortValue: (r) => r.icdCode ?? "", cell: (r) => (r.icdCode ? <span className="font-mono">{r.icdCode}</span> : "None") },
    { key: "diagnosis", header: "Diagnosis", sortValue: (r) => r.diagnosis, cell: (r) => r.diagnosis },
    { key: "opd", header: "OPD visits", numeric: true, sortValue: (r) => r.opdCount, cell: (r) => r.opdCount },
    { key: "ipd", header: "IPD discharges", numeric: true, sortValue: (r) => r.ipdCount, cell: (r) => r.ipdCount },
    { key: "total", header: "Total", numeric: true, sortValue: (r) => r.total, cell: (r) => r.total },
  ];
  return (
    <MisFrame
      title="Disease statistics"
      description="The 50 most frequent diagnoses, from OPD visits and IPD discharge summaries"
      current="/mis/diseases"
      range={range}
      onRangeChange={set}
      error={query.error?.message}
      unavailable={d?.unavailable}
    >
      <Card title="Top diagnoses">
        <DataTable caption="Top diagnoses" columns={columns} rows={d?.diseases} rowKey={(r) => r.icdCode ?? r.diagnosis.toLowerCase()} emptyMessage="No diagnoses recorded in these days." loading={query.isPending} busy={query.isPlaceholderData} />
      </Card>
    </MisFrame>
  );
}
