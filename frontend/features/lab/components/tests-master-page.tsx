"use client";

import Link from "next/link";
import { useState } from "react";
import { useServices } from "@/features/settings";
import { Button, buttonClass } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Dialog } from "@/shared/components/dialog";
import { PageHeader } from "@/shared/components/page-header";
import { StatusPill } from "@/shared/components/status-pill";
import { formatMoney } from "@/shared/lib/format";
import { useCreateLabTest, useLabTests } from "../hooks/use-lab";
import {
  LAB_SAMPLE_TYPES,
  type LabSampleType,
  type LabTestSummary,
} from "../types";

export function TestsMasterPage() {
  const [page, setPage] = useState(1);
  const [pageSize] = useState(25);
  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);

  // Form states
  const [serviceId, setServiceId] = useState("");
  const [sampleType, setSampleType] = useState<LabSampleType>("BLOOD");
  const [turnaroundHours, setTurnaroundHours] = useState(4);
  const [parameterName, setParameterName] = useState("");
  const [parameterUnit, setParameterUnit] = useState("");
  const [normalLow, setNormalLow] = useState("");
  const [normalHigh, setNormalHigh] = useState("");
  const [criticalLow, setCriticalLow] = useState("");
  const [criticalHigh, setCriticalHigh] = useState("");

  const testsQuery = useLabTests({
    page,
    pageSize,
    search: search.trim() || undefined,
  });

  const servicesQuery = useServices({
    page: 1,
    pageSize: 100,
    category: "LAB_TEST",
    isActive: true,
  });

  const createTestMutation = useCreateLabTest();

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!serviceId) return;

    createTestMutation.mutate(
      {
        serviceId,
        sampleType,
        turnaroundHours: turnaroundHours || null,
        isActive: true,
        parameters: parameterName.trim()
          ? [
              {
                name: parameterName.trim(),
                unit: parameterUnit.trim() || null,
                decimalPlaces: 1,
                defaultNormalLow: normalLow ? parseFloat(normalLow) : null,
                defaultNormalHigh: normalHigh ? parseFloat(normalHigh) : null,
                defaultCriticalLow: criticalLow ? parseFloat(criticalLow) : null,
                defaultCriticalHigh: criticalHigh ? parseFloat(criticalHigh) : null,
                position: 0,
                ranges: [],
              },
            ]
          : [],
      },
      {
        onSuccess: () => {
          setDialogOpen(false);
          setServiceId("");
          setParameterName("");
          setParameterUnit("");
          setNormalLow("");
          setNormalHigh("");
          setCriticalLow("");
          setCriticalHigh("");
        },
      },
    );
  };

  const columns: Column<LabTestSummary>[] = [
    {
      key: "code",
      header: "Code",
      cell: (t) => <span className="font-mono font-medium text-ink">{t.code}</span>,
    },
    {
      key: "name",
      header: "Test Name",
      cell: (t) => <span className="font-medium text-ink">{t.name}</span>,
    },
    {
      key: "sampleType",
      header: "Specimen",
      cell: (t) => <span className="text-label text-ink-muted">{t.sampleType}</span>,
    },
    {
      key: "tat",
      header: "TAT (hrs)",
      numeric: true,
      cell: (t) => t.turnaroundHours ?? "—",
    },
    {
      key: "parameters",
      header: "Parameters",
      numeric: true,
      cell: (t) => t.parameterCount,
    },
    {
      key: "price",
      header: "Base Price",
      numeric: true,
      cell: (t) => <span className="font-mono">{formatMoney(t.basePrice * 100)}</span>,
    },
    {
      key: "status",
      header: "Status",
      cell: (t) => (
        <StatusPill tone={t.isActive ? "success" : "neutral"}>
          {t.isActive ? "Active" : "Inactive"}
        </StatusPill>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Lab Test Master"
        description="Configure laboratory investigation master catalog, specimen types, and normal ranges."
        actions={
          <div className="flex items-center gap-2">
            <Link href="/lab" className={buttonClass("ghost", "md")}>
              Back to Worklist
            </Link>
            <Button variant="primary" onClick={() => setDialogOpen(true)}>
              Add New Lab Test
            </Button>
          </div>
        }
      />

      {/* Search */}
      <div className="w-full sm:w-80">
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Search test name or code…"
          className="w-full rounded-md border border-border bg-surface px-3 py-2 text-body text-ink placeholder:text-ink-muted focus:border-primary focus:outline-none"
        />
      </div>

      <DataTable
        rows={testsQuery.data?.data}
        columns={columns}
        rowKey={(t) => t.id}
        caption="Lab test master catalog"
        emptyMessage="No lab tests configured yet."
        loading={testsQuery.isPending}
        error={testsQuery.error?.message}
        pagination={{
          page,
          pageSize,
          total: testsQuery.data?.meta.total ?? 0,
          onPageChange: setPage,
        }}
      />

      {/* Add Test Dialog */}
      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title="Configure Lab Test"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" type="button" onClick={() => setDialogOpen(false)} disabled={createTestMutation.isPending}>
              Cancel
            </Button>
            <Button variant="primary" type="button" onClick={handleCreate} disabled={!serviceId || createTestMutation.isPending}>
              {createTestMutation.isPending ? "Creating…" : "Create Lab Test"}
            </Button>
          </div>
        }
      >
        <div className="space-y-4 py-2">
          <div>
            <label htmlFor="service-select" className="block text-label font-medium text-ink mb-1">
              Link to Service Master *
            </label>
            <select
              id="service-select"
              aria-label="Link to Service Master"
              required
              value={serviceId}
              onChange={(e) => setServiceId(e.target.value)}
              className="w-full rounded border border-border bg-surface px-3 py-2 text-body"
            >
              <option value="">Select a service item…</option>
              {servicesQuery.data?.data.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code}) - {formatMoney(s.priceMinor)}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="specimen-select" className="block text-label font-medium text-ink mb-1">
                Specimen Type *
              </label>
              <select
                id="specimen-select"
                aria-label="Specimen Type"
                value={sampleType}
                onChange={(e) => setSampleType(e.target.value as LabSampleType)}
                className="w-full rounded border border-border bg-surface px-3 py-2 text-body"
              >
                {LAB_SAMPLE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="tat-input" className="block text-label font-medium text-ink mb-1">
                Turnaround Hours
              </label>
              <input
                id="tat-input"
                aria-label="Turnaround Hours"
                type="number"
                min={1}
                value={turnaroundHours}
                onChange={(e) => setTurnaroundHours(parseInt(e.target.value, 10) || 1)}
                className="w-full rounded border border-border bg-surface px-3 py-2 text-body"
              />
            </div>
          </div>

          {/* Primary parameter definition */}
          <div className="rounded-lg border border-border bg-surface-sunken p-4 space-y-3">
            <div className="text-label font-semibold text-ink">Primary Parameter</div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="param-name-input" className="block text-caption font-medium text-ink-muted mb-1">
                  Parameter Name
                </label>
                <input
                  id="param-name-input"
                  aria-label="Parameter Name"
                  type="text"
                  value={parameterName}
                  onChange={(e) => setParameterName(e.target.value)}
                  placeholder="e.g. Hemoglobin"
                  className="w-full rounded border border-border bg-surface px-2.5 py-1.5 text-body"
                />
              </div>
              <div>
                <label htmlFor="param-unit-input" className="block text-caption font-medium text-ink-muted mb-1">
                  Unit
                </label>
                <input
                  id="param-unit-input"
                  aria-label="Unit"
                  type="text"
                  value={parameterUnit}
                  onChange={(e) => setParameterUnit(e.target.value)}
                  placeholder="e.g. g/dL, mg/dL"
                  className="w-full rounded border border-border bg-surface px-2.5 py-1.5 text-body"
                />
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2">
              <div>
                <label htmlFor="normal-low-input" className="block text-caption text-ink-muted">Normal Low</label>
                <input
                  id="normal-low-input"
                  aria-label="Normal Low"
                  type="number"
                  step="any"
                  value={normalLow}
                  onChange={(e) => setNormalLow(e.target.value)}
                  placeholder="12.0"
                  className="w-full rounded border border-border bg-surface px-2 py-1 text-label font-mono"
                />
              </div>
              <div>
                <label htmlFor="normal-high-input" className="block text-caption text-ink-muted">Normal High</label>
                <input
                  id="normal-high-input"
                  aria-label="Normal High"
                  type="number"
                  step="any"
                  value={normalHigh}
                  onChange={(e) => setNormalHigh(e.target.value)}
                  placeholder="16.0"
                  className="w-full rounded border border-border bg-surface px-2 py-1 text-label font-mono"
                />
              </div>
              <div>
                <label htmlFor="panic-low-input" className="block text-caption text-ink-muted">Panic (LL)</label>
                <input
                  id="panic-low-input"
                  aria-label="Panic (LL)"
                  type="number"
                  step="any"
                  value={criticalLow}
                  onChange={(e) => setCriticalLow(e.target.value)}
                  placeholder="7.0"
                  className="w-full rounded border border-border bg-surface px-2 py-1 text-label font-mono text-critical"
                />
              </div>
              <div>
                <label htmlFor="panic-high-input" className="block text-caption text-ink-muted">Panic (HH)</label>
                <input
                  id="panic-high-input"
                  aria-label="Panic (HH)"
                  type="number"
                  step="any"
                  value={criticalHigh}
                  onChange={(e) => setCriticalHigh(e.target.value)}
                  placeholder="20.0"
                  className="w-full rounded border border-border bg-surface px-2 py-1 text-label font-mono text-critical"
                />
              </div>
            </div>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
