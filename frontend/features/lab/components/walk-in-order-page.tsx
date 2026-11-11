"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { usePatientSearch } from "@/features/patients";
import { Alert } from "@/shared/components/alert";
import { Button, buttonClass } from "@/shared/components/button";
import { PageHeader } from "@/shared/components/page-header";
import { formatMoney } from "@/shared/lib/format";
import { useCreateLabOrder, useLabTests } from "../hooks/use-lab";

export function WalkInOrderPage() {
  const router = useRouter();

  // Patient selection state
  const [patientSearch, setPatientSearch] = useState("");
  const [selectedPatient, setSelectedPatient] = useState<{ id: string; fullName: string; mrn: string } | null>(null);

  // Tests selection state
  const [selectedTestIds, setSelectedTestIds] = useState<string[]>([]);
  const [testSearch, setTestSearch] = useState("");

  // Queries & Mutations
  const patientsQuery = usePatientSearch({
    page: 1,
    pageSize: 8,
    search: patientSearch.trim() || undefined,
  });

  const testsQuery = useLabTests({
    page: 1,
    pageSize: 100,
    isActive: true,
    search: testSearch.trim() || undefined,
  });

  const createOrderMutation = useCreateLabOrder();

  const activeTests = testsQuery.data?.data ?? [];
  const selectedTests = activeTests.filter((t) => selectedTestIds.includes(t.id));
  const totalAmount = selectedTests.reduce((sum, t) => sum + t.basePrice, 0);

  const toggleTest = (testId: string) => {
    setSelectedTestIds((prev) =>
      prev.includes(testId) ? prev.filter((id) => id !== testId) : [...prev, testId],
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPatient || selectedTestIds.length === 0) return;

    createOrderMutation.mutate(
      {
        patientId: selectedPatient.id,
        testIds: selectedTestIds,
      },
      {
        onSuccess: (order) => {
          router.push(`/lab/orders/${order.id}`);
        },
      },
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="New Walk-in Lab Order"
        description="Place an outpatient lab order and automatically open a draft bill."
        actions={
          <Link href="/lab" className={buttonClass("ghost", "md")}>
            Cancel
          </Link>
        }
      />

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Step 1: Patient Selection */}
        <div className="rounded-lg border border-border bg-surface p-5 space-y-4">
          <h3 className="text-section-title font-semibold text-ink">1. Select Patient</h3>

          {selectedPatient ? (
            <div className="flex items-center justify-between rounded-lg border border-primary/40 bg-primary-soft/10 p-4">
              <div>
                <div className="font-semibold text-body text-ink">{selectedPatient.fullName}</div>
                <div className="text-label text-ink-muted">UHID: {selectedPatient.mrn}</div>
              </div>
              <Button size="sm" variant="ghost" onClick={() => setSelectedPatient(null)}>
                Change Patient
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              <input
                type="search"
                value={patientSearch}
                onChange={(e) => setPatientSearch(e.target.value)}
                placeholder="Search patient by name, mobile, or MRN…"
                className="w-full rounded-md border border-border bg-surface px-3 py-2 text-body text-ink focus:border-primary focus:outline-none"
              />

              {patientsQuery.data?.data && patientsQuery.data.data.length > 0 ? (
                <div className="divide-y divide-border rounded-md border border-border max-h-56 overflow-y-auto">
                  {patientsQuery.data.data.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setSelectedPatient({ id: p.id, fullName: p.fullName, mrn: p.mrn });
                        setPatientSearch("");
                      }}
                      className="flex w-full items-center justify-between p-3 text-left hover:bg-surface-sunken transition-colors"
                    >
                      <div>
                        <div className="font-medium text-ink">{p.fullName}</div>
                        <div className="text-caption text-ink-muted">UHID: {p.mrn} · {p.phone || "No phone"}</div>
                      </div>
                      <span className="text-label text-primary font-medium">Select</span>
                    </button>
                  ))}
                </div>
              ) : patientSearch.trim() ? (
                <div className="text-caption text-ink-muted italic">No patients found matching &ldquo;{patientSearch}&rdquo;.</div>
              ) : null}
            </div>
          )}
        </div>

        {/* Step 2: Test Selection */}
        <div className="rounded-lg border border-border bg-surface p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h3 className="text-section-title font-semibold text-ink">2. Select Lab Tests</h3>
            <div className="w-full sm:w-64">
              <input
                type="search"
                value={testSearch}
                onChange={(e) => setTestSearch(e.target.value)}
                placeholder="Filter tests…"
                className="w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-label text-ink focus:border-primary focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-80 overflow-y-auto p-1">
            {activeTests.map((test) => {
              const isSelected = selectedTestIds.includes(test.id);
              return (
                <div
                  key={test.id}
                  onClick={() => toggleTest(test.id)}
                  className={`flex items-start justify-between p-3 rounded-lg border cursor-pointer transition-colors ${
                    isSelected
                      ? "border-primary bg-primary-soft/10 text-primary"
                      : "border-border bg-surface hover:bg-surface-sunken"
                  }`}
                >
                  <div className="space-y-0.5">
                    <div className="font-medium text-body text-ink flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => {}} // handled by parent onClick
                        className="rounded border-border"
                      />
                      <span>{test.name}</span>
                    </div>
                    <div className="text-caption text-ink-muted pl-5">
                      Specimen: {test.sampleType} {test.turnaroundHours ? `· TAT: ${test.turnaroundHours}h` : ""}
                    </div>
                  </div>
                  <div className="font-mono font-medium text-label text-ink">
                    {formatMoney(test.basePrice * 100)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Step 3: Order Summary & Draft Bill Note */}
        <div className="rounded-lg border border-border bg-surface p-5 space-y-4">
          <h3 className="text-section-title font-semibold text-ink">3. Order Summary & Billing</h3>

          <div className="flex items-center justify-between border-b border-border pb-3">
            <span className="text-label text-ink-muted">Selected Tests Count</span>
            <span className="font-medium text-ink">{selectedTests.length}</span>
          </div>

          <div className="flex items-center justify-between border-b border-border pb-3 text-body">
            <span className="font-semibold text-ink">Total Bill Amount</span>
            <span className="font-mono font-bold text-section-title text-ink">
              {formatMoney(totalAmount * 100)}
            </span>
          </div>

          <Alert tone="info" title="Automatic Draft Bill">
            Placing this walk-in order will create the lab order and immediately generate a draft bill for this patient in the billing department.
          </Alert>

          {createOrderMutation.isError && (
            <Alert tone="critical" title="Could not create order">
              {createOrderMutation.error.message}
            </Alert>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <Button
              variant="primary"
              size="md"
              type="submit"
              disabled={!selectedPatient || selectedTestIds.length === 0 || createOrderMutation.isPending}
            >
              {createOrderMutation.isPending ? "Placing Order…" : "Place Order & Open Draft Bill"}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}
