"use client";

import Link from "next/link";
import { useState } from "react";
import { useServices } from "@/features/settings";
import { Button, buttonClass } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Combobox } from "@/shared/components/combobox";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { StatusPill } from "@/shared/components/status-pill";
import { formatMoney } from "@/shared/lib/format";
import { useCreateLabTest, useLabTests } from "../hooks/use-lab";
import {
  LAB_SAMPLE_TYPE_LABELS,
  LAB_SAMPLE_TYPES,
  type LabSampleType,
  type LabTestSummary,
} from "../types";

// A typed limit, or null when blank or not a number (never NaN, which JSON sends as null anyway).
const toLimit = (v: string) => {
  const n = Number(v.trim());
  return v.trim() === "" || !Number.isFinite(n) ? null : n;
};

export function TestsMasterPage() {
  const [page, setPage] = useState(1);
  const [pageSize] = useState(25);
  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);

  // Form states
  const [serviceId, setServiceId] = useState("");
  const [sampleType, setSampleType] = useState<LabSampleType>("BLOOD");
  // Kept as typed, so clearing the box means "not set" (the API takes null) instead of 1 hour.
  const [turnaroundHours, setTurnaroundHours] = useState("4");
  const tat = turnaroundHours.trim();
  const tatError = tat !== "" && !/^\d{1,3}$/.test(tat) ? "Enter whole hours, e.g. 4" : tat !== "" && Number(tat) < 1 ? "At least 1 hour" : null;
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

  // Searched on the server: the service master can hold more lab services than one page.
  const [serviceSearch, setServiceSearch] = useState("");
  const servicesQuery = useServices({
    page: 1,
    pageSize: 50,
    category: "LAB_TEST",
    isActive: true,
    search: serviceSearch.trim() || undefined,
  });

  const createTestMutation = useCreateLabTest();

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!serviceId || tatError) return;

    createTestMutation.mutate(
      {
        serviceId,
        sampleType,
        turnaroundHours: tat ? Number(tat) : null,
        isActive: true,
        parameters: parameterName.trim()
          ? [
              {
                name: parameterName.trim(),
                unit: parameterUnit.trim() || null,
                decimalPlaces: 1,
                defaultNormalLow: toLimit(normalLow),
                defaultNormalHigh: toLimit(normalHigh),
                defaultCriticalLow: toLimit(criticalLow),
                defaultCriticalHigh: toLimit(criticalHigh),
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
      cell: (t) => <span className="text-label text-ink-muted">{LAB_SAMPLE_TYPE_LABELS[t.sampleType]}</span>,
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
            <Button variant="primary" type="button" onClick={handleCreate} disabled={!serviceId || !!tatError || createTestMutation.isPending}>
              {createTestMutation.isPending ? "Creating…" : "Create Lab Test"}
            </Button>
          </div>
        }
      >
        <div className="space-y-4 py-2">
          <Field label="Service" htmlFor="service-select" required hint="The lab service in the service master; its price is billed">
            <Combobox
              id="service-select"
              value={serviceId}
              onChange={setServiceId}
              onSearchChange={setServiceSearch}
              loading={servicesQuery.isPending}
              placeholder="Type a test name or code"
              emptyMessage={servicesQuery.isError ? "The services could not load. Close and try again." : serviceSearch.trim() ? "No service matches." : "No lab services yet. Add them under Services first."}
              options={(servicesQuery.data?.data ?? []).map((s) => ({ value: s.id, label: s.name, caption: `${s.code} · ${formatMoney(s.priceMinor)}` }))}
            />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Sample" htmlFor="specimen-select" required>
              <Select id="specimen-select" value={sampleType} onChange={(e) => setSampleType(e.target.value as LabSampleType)}>
                {LAB_SAMPLE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {LAB_SAMPLE_TYPE_LABELS[t]}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Turnaround in hours (optional)" htmlFor="tat-input" error={tatError ?? undefined}>
              <Input
                id="tat-input"
                inputMode="numeric"
                className="font-mono"
                invalid={!!tatError}
                value={turnaroundHours}
                onChange={(e) => setTurnaroundHours(e.target.value)}
              />
            </Field>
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
                  maxLength={120}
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
                  maxLength={30}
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
