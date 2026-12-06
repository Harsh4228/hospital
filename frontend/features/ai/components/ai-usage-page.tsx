"use client";

import { useState } from "react";
import { Alert } from "@/shared/components/alert";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Field, Select } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { StatCard } from "@/shared/components/stat-card";
import { StatusPill } from "@/shared/components/status-pill";
import { useListState } from "@/shared/hooks/use-list-state";
import { formatDateTime, formatDay } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useAiRequests, useAiStatus, useAiUsage } from "../hooks/use-ai";
import { usageRangeSchema, usageRangeToQuery } from "../schemas/ai-schemas";
import { FEATURE_LABELS, type AiFeature, type AiRequestLog, type AiUsageRow } from "../types";

const FEATURES = Object.keys(FEATURE_LABELS) as AiFeature[];

export function AiUsagePage() {
  const { hospital } = useSessionInfo();
  const status = useAiStatus();
  const [range, setRange] = useState({ from: "", to: "" });
  const parsed = usageRangeSchema.safeParse(range);
  const query = parsed.success ? usageRangeToQuery(parsed.data) : {};
  const usage = useAiUsage(query);
  const list = useListState({ filters: { feature: "" } });
  const requests = useAiRequests({ ...list.query, feature: (list.filters.feature || undefined) as AiFeature | undefined, ...query });

  const dayColumns: Column<AiUsageRow>[] = [
    { key: "day", header: "Day", cell: (r) => <span className="font-mono">{formatDay(r.day)}</span> },
    { key: "feature", header: "Helper", cell: (r) => FEATURE_LABELS[r.feature] },
    { key: "count", header: "Uses", numeric: true, cell: (r) => r.count },
    { key: "failed", header: "Failed", numeric: true, cell: (r) => r.failed },
    { key: "in", header: "Tokens in", numeric: true, cell: (r) => r.inputTokens },
    { key: "out", header: "Tokens out", numeric: true, cell: (r) => r.outputTokens },
  ];
  const logColumns: Column<AiRequestLog>[] = [
    { key: "at", header: "When", cell: (r) => <span className="font-mono text-label whitespace-nowrap">{formatDateTime(r.createdAt, hospital.timezone)}</span> },
    { key: "feature", header: "Helper", cell: (r) => FEATURE_LABELS[r.feature] },
    { key: "status", header: "Result", cell: (r) => (r.status === "SUCCEEDED" ? <StatusPill tone="success">Draft made</StatusPill> : <StatusPill tone="warning">{`Failed${r.errorCode ? ` (${r.errorCode})` : ""}`}</StatusPill>) },
    { key: "tokens", header: "Tokens in / out", numeric: true, cell: (r) => `${r.inputTokens ?? "-"} / ${r.outputTokens ?? "-"}` },
    { key: "latency", header: "Took", numeric: true, cell: (r) => `${(r.latencyMs / 1000).toFixed(1)} s` },
  ];

  return (
    <>
      <PageHeader title="AI usage" description="Each use of an AI helper: counts, tokens and timing. Prompts and drafts are never stored." />
      <div className="flex flex-col gap-6">
        {status.data && !status.data.enabled && (
          <Alert tone="info" title="AI helpers are off">
            {status.data.reason ?? "Turn them on with AI_FEATURES_ENABLED and ANTHROPIC_API_KEY."}
          </Alert>
        )}
        <div className="flex flex-wrap items-end gap-3">
          <Field label="From" htmlFor="ai-from">
            <DatePicker id="ai-from" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} />
          </Field>
          <Field label="To" htmlFor="ai-to" error={parsed.success ? undefined : parsed.error.issues[0]?.message}>
            <DatePicker id="ai-to" value={range.to} invalid={!parsed.success} onChange={(e) => setRange({ ...range, to: e.target.value })} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          {FEATURES.map((f) => {
            const t = usage.data?.totals.find((x) => x.feature === f);
            return <StatCard key={f} label={FEATURE_LABELS[f]} value={t?.count ?? 0} meta={t ? `${t.failed} failed` : undefined} loading={usage.isPending} />;
          })}
        </div>
        <DataTable caption="Uses per day" columns={dayColumns} rows={usage.data?.days} rowKey={(r) => `${r.day}-${r.feature}`} loading={usage.isPending} error={usage.error?.message} emptyMessage="No AI use in this range." />
        <DataTable
          caption="Request log"
          columns={logColumns}
          rows={requests.data?.data}
          rowKey={(r) => r.id}
          loading={requests.isPending}
          busy={requests.isPlaceholderData}
          error={requests.error?.message}
          emptyMessage="No AI requests."
          toolbar={
            <Field label="Helper" htmlFor="ai-filter-feature">
              <Select id="ai-filter-feature" value={list.filters.feature} onChange={(e) => list.setFilter("feature", e.target.value)}>
                <option value="">All helpers</option>
                {FEATURES.map((f) => (
                  <option key={f} value={f}>
                    {FEATURE_LABELS[f]}
                  </option>
                ))}
              </Select>
            </Field>
          }
          pagination={requests.data && { ...requests.data.meta, onPageChange: list.setPage }}
        />
      </div>
    </>
  );
}
