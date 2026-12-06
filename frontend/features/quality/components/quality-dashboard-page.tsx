"use client";

import { AlertTriangle, CalendarClock, TrendingDown } from "lucide-react";
import Link from "next/link";
import { Alert } from "@/shared/components/alert";
import { Card } from "@/shared/components/card";
import { DataTable, type Column } from "@/shared/components/data-table";
import { PageHeader } from "@/shared/components/page-header";
import { ContentSkeleton } from "@/shared/components/skeleton";
import { StatCard } from "@/shared/components/stat-card";
import { StatusPill } from "@/shared/components/status-pill";
import { formatDay } from "@/shared/lib/format";
import { useQualityDashboard } from "../hooks/use-quality";
import { SEVERITY, type QualityDashboard, type QualityIndicator } from "../types";
import { formatRate, targetWords } from "./indicator-format";

type Overdue = QualityDashboard["overdueCapas"][number];

export function QualityDashboardPage() {
  const dash = useQualityDashboard();
  if (dash.isPending) return <ContentSkeleton />;
  if (dash.error) return <Alert tone="critical" title="Dashboard not loaded">{dash.error.message}</Alert>;
  const d = dash.data;

  const overdueColumns: Column<Overdue>[] = [
    { key: "inc", header: "Incident", cell: (c) => <span className="font-mono">{c.incidentNumber}</span> },
    { key: "action", header: "Action", cell: (c) => c.action },
    { key: "owner", header: "Owner", cell: (c) => c.owner },
    { key: "due", header: "Was due", cell: (c) => <span className="font-mono text-label">{formatDay(c.dueOn)}</span> },
  ];
  const offColumns: Column<QualityIndicator>[] = [
    { key: "code", header: "Code", cell: (i) => <span className="font-mono">{i.code}</span> },
    { key: "name", header: "Indicator", cell: (i) => i.name },
    { key: "month", header: "Month", cell: (i) => <span className="font-mono">{i.latest?.month}</span> },
    { key: "rate", header: "Rate", numeric: true, cell: (i) => formatRate(i.latest?.rate ?? null, i.unit) },
    { key: "target", header: "Target", cell: (i) => targetWords(i) },
  ];

  return (
    <>
      <PageHeader title="Quality overview" description="Open incidents, overdue corrective actions and indicators off target." />
      <div className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard label="Open incidents" value={d.openIncidentsTotal} icon={AlertTriangle} href="/quality/incidents" />
          <StatCard label="Overdue actions" value={d.overdueCapas.length} icon={CalendarClock} />
          <StatCard label="Indicators off target" value={d.indicatorsOffTarget.length} icon={TrendingDown} href="/quality/indicators" />
        </div>
        <Card title="Open incidents by harm">
          <ul className="flex flex-wrap gap-3">
            {d.openIncidents.map((s) => (
              <li key={s.severity} className="flex items-center gap-2">
                <StatusPill tone={SEVERITY[s.severity].tone}>{SEVERITY[s.severity].label}</StatusPill>
                <span className="font-mono">{s.count}</span>
              </li>
            ))}
          </ul>
        </Card>
        <DataTable
          caption="Overdue corrective actions"
          columns={overdueColumns}
          rows={d.overdueCapas}
          rowKey={(c) => c.id}
          rowHref={(c) => `/quality/incidents/${c.incidentId}`}
          emptyMessage="No overdue actions."
        />
        <DataTable
          caption="Indicators off target (latest month)"
          columns={offColumns}
          rows={d.indicatorsOffTarget}
          rowKey={(i) => i.id}
          rowHref={(i) => `/quality/indicators/${i.id}`}
          emptyMessage="Every indicator met its target in its latest month."
        />
        <p className="text-label text-ink-muted">
          <Link href="/quality/audits" className="text-primary underline">
            See audits
          </Link>
        </p>
      </div>
    </>
  );
}
