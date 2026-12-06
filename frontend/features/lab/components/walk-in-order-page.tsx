"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { usePatientSearch } from "@/features/patients";
import { Alert } from "@/shared/components/alert";
import { Button, buttonClass } from "@/shared/components/button";
import { PageHeader } from "@/shared/components/page-header";
import { formatMoney } from "@/shared/lib/format";
import { useCreateLabOrder, useLabPackages, useLabTests } from "../hooks/use-lab";
import { LAB_SAMPLE_TYPE_LABELS, type LabPackage, type LabTestSummary } from "../types";

export function WalkInOrderPage() {
  const router = useRouter();

  // Patient selection state
  const [patientSearch, setPatientSearch] = useState("");
  const [selectedPatient, setSelectedPatient] = useState<{ id: string; fullName: string; mrn: string } | null>(null);

  // Tests selection state
  // The picked tests themselves, not just ids: the list below shows only what the search finds, and
  // the summary must still count a test picked before the search changed.
  const [pickedTests, setPickedTests] = useState<LabTestSummary[]>([]);
  const selectedTestIds = pickedTests.map((t) => t.id);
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

  const packagesQuery = useLabPackages({ page: 1, pageSize: 100, isActive: true });
  const [selectedPackages, setSelectedPackages] = useState<LabPackage[]>([]);

  const createOrderMutation = useCreateLabOrder();

  const activeTests = testsQuery.data?.data ?? [];
  const activePackages = packagesQuery.data?.data ?? [];
  // A test inside a chosen package is done and billed with the package, so it is not charged again.
  const inPackage = new Set(selectedPackages.flatMap((p) => p.tests.map((t) => t.testId)));
  const selectedTests = pickedTests.filter((t) => !inPackage.has(t.id));
  const totalMinor =
    selectedPackages.reduce((sum, p) => sum + p.priceMinor, 0) + selectedTests.reduce((sum, t) => sum + Math.round(t.basePrice * 100), 0);
  const nothingChosen = selectedTestIds.length === 0 && selectedPackages.length === 0;

  const toggleTest = (test: LabTestSummary) => {
    setPickedTests((prev) => (prev.some((t) => t.id === test.id) ? prev.filter((t) => t.id !== test.id) : [...prev, test]));
  };

  const togglePackage = (pkg: LabPackage) => {
    setSelectedPackages((prev) => (prev.some((p) => p.id === pkg.id) ? prev.filter((p) => p.id !== pkg.id) : [...prev, pkg]));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPatient || nothingChosen) return;

    createOrderMutation.mutate(
      {
        patientId: selectedPatient.id,
        testIds: selectedTests.map((t) => t.id),
        packageIds: selectedPackages.map((p) => p.id),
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
        title="Walk-in lab order"
        description="Lab tests for a patient without a doctor's visit. A draft bill opens when you place the order."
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
                <div className="text-label text-ink-muted">MRN: {selectedPatient.mrn}</div>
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
                        <div className="text-caption text-ink-muted">MRN: {p.mrn} · {p.phone || "No phone"}</div>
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

        {/* Packages: several tests at one package price */}
        {activePackages.length > 0 && (
          <div className="rounded-lg border border-border bg-surface p-5 space-y-4">
            <h3 className="text-section-title font-semibold text-ink">2. Packages (optional)</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {activePackages.map((pkg) => {
                const isSelected = selectedPackages.some((p) => p.id === pkg.id);
                return (
                  <label
                    key={pkg.id}
                    htmlFor={`pkg-${pkg.id}`}
                    className={`flex items-start justify-between gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                      isSelected ? "border-primary bg-primary-soft/10" : "border-border bg-surface hover:bg-surface-sunken"
                    }`}
                  >
                    <span className="flex items-start gap-2">
                      <input
                        id={`pkg-${pkg.id}`}
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => togglePackage(pkg)}
                        className="mt-1 rounded border-border accent-primary"
                      />
                      <span className="space-y-0.5">
                        <span className="block font-medium text-body text-ink">{pkg.name}</span>
                        <span className="block text-caption text-ink-muted">{pkg.tests.map((t) => t.name).join(", ")}</span>
                      </span>
                    </span>
                    <span className="font-mono font-medium text-label text-ink">{formatMoney(pkg.priceMinor)}</span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {/* Step 2: Test Selection */}
        <div className="rounded-lg border border-border bg-surface p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h3 className="text-section-title font-semibold text-ink">{activePackages.length > 0 ? "3. Single tests" : "2. Select Lab Tests"}</h3>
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
              const isSelected = selectedTestIds.includes(test.id) || inPackage.has(test.id);
              if (inPackage.has(test.id)) {
                return (
                  <div key={test.id} className="flex items-start justify-between p-3 rounded-lg border border-border bg-surface-sunken">
                    <div className="font-medium text-body text-ink">{test.name}</div>
                    <span className="text-caption text-ink-muted">In the package</span>
                  </div>
                );
              }
              return (
                <div
                  key={test.id}
                  onClick={() => toggleTest(test)}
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
                      Specimen: {LAB_SAMPLE_TYPE_LABELS[test.sampleType]} {test.turnaroundHours ? `· TAT: ${test.turnaroundHours}h` : ""}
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
          <h3 className="text-section-title font-semibold text-ink">Order summary and billing</h3>

          {selectedPackages.length > 0 && (
            <div className="flex items-center justify-between border-b border-border pb-3">
              <span className="text-label text-ink-muted">Packages</span>
              <span className="font-medium text-ink">{selectedPackages.length}</span>
            </div>
          )}

          <div className="flex items-center justify-between border-b border-border pb-3">
            <span className="text-label text-ink-muted">Single tests</span>
            <span className="font-medium text-ink">{selectedTests.length}</span>
          </div>

          <div className="flex items-center justify-between border-b border-border pb-3 text-body">
            <span className="font-semibold text-ink">Total</span>
            <span className="font-mono font-bold text-section-title text-ink" data-testid="walk-in-total">
              {formatMoney(totalMinor)}
            </span>
          </div>

          <Alert tone="info" title="Draft bill">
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
              disabled={!selectedPatient || nothingChosen || createOrderMutation.isPending}
            >
              {createOrderMutation.isPending ? "Placing order…" : "Place order and open the bill"}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}
