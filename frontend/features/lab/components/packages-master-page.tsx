"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import type { z } from "zod";
import { useServices } from "@/features/settings";
import { Alert } from "@/shared/components/alert";
import { Button, buttonClass } from "@/shared/components/button";
import { Combobox } from "@/shared/components/combobox";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Dialog } from "@/shared/components/dialog";
import { Checkbox, Field, Textarea } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { useListState } from "@/shared/hooks/use-list-state";
import { formatMoney } from "@/shared/lib/format";
import { applyApiErrors } from "@/shared/lib/forms";
import { toast } from "@/shared/lib/toast";
import { useCreateLabPackage, useLabPackages, useLabTests, useUpdateLabPackage } from "../hooks/use-lab";
import { labPackageSchema, type LabPackageForm } from "../schemas/lab-schemas";
import type { LabPackage } from "../types";

type PackageFormInput = z.input<typeof labPackageSchema>;

function PackageDialog({ pkg, open, onClose }: { pkg: LabPackage | null; open: boolean; onClose: () => void }) {
  const create = useCreateLabPackage();
  const update = useUpdateLabPackage();
  const saving = create.isPending || update.isPending;
  const [formError, setFormError] = useState<string | null>(null);
  const [testSearch, setTestSearch] = useState("");

  // Searched on the server: the service master can hold more lab services than one page.
  const [serviceSearch, setServiceSearch] = useState("");
  const services = useServices({ page: 1, pageSize: 50, category: "LAB_TEST", isActive: true, search: serviceSearch.trim() || undefined });
  const tests = useLabTests({ page: 1, pageSize: 100, isActive: true, search: testSearch.trim() || undefined }, { enabled: open });

  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<PackageFormInput, unknown, LabPackageForm>({
    resolver: zodResolver(labPackageSchema),
    values: {
      serviceId: pkg?.serviceId ?? "",
      description: pkg?.description ?? "",
      isActive: pkg?.isActive ?? true,
      testIds: pkg?.tests.map((t) => t.testId) ?? [],
    },
  });

  const onSubmit = handleSubmit((body) => {
    setFormError(null);
    const done = () => {
      onClose();
      toast(pkg ? "Package saved" : "Package added");
    };
    const failed = (error: Error) => setFormError(applyApiErrors(error, setError, ["serviceId", "testIds", "description"]));
    if (pkg) {
      update.mutate(
        { id: pkg.id, body: { description: body.description || null, isActive: body.isActive, testIds: body.testIds, version: pkg.version } },
        { onSuccess: done, onError: failed },
      );
    } else {
      create.mutate(body, { onSuccess: done, onError: failed });
    }
  });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={pkg ? `Edit ${pkg.name}` : "Add lab package"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="lab-package-form" disabled={saving}>
            {saving ? "Saving…" : pkg ? "Save changes" : "Add package"}
          </Button>
        </>
      }
    >
      <form id="lab-package-form" onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="critical" title="Not saved">
            {formError}
          </Alert>
        )}
        {pkg ? (
          <div className="text-body text-ink">
            <span className="font-mono text-label text-ink-muted">{pkg.code}</span> {pkg.name} · {formatMoney(pkg.priceMinor)}
            <div className="text-caption text-ink-muted">Code, name and price come from the service master.</div>
          </div>
        ) : (
          <Field
            label="Service"
            htmlFor="package-service"
            required
            hint="A lab service in the service master that holds the package name and its one price"
            error={errors.serviceId?.message}
          >
            <Controller
              control={control}
              name="serviceId"
              render={({ field }) => (
                <Combobox
                  id="package-service"
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  onSearchChange={setServiceSearch}
                  invalid={!!errors.serviceId}
                  loading={services.isPending}
                  placeholder="Type a package name or code"
                  emptyMessage={services.isError ? "The services could not load. Close and try again." : "No service matches. Add the package under Services first."}
                  options={(services.data?.data ?? []).map((s) => ({ value: s.id, label: s.name, caption: `${s.code} · ${formatMoney(s.priceMinor)}` }))}
                />
              )}
            />
          </Field>
        )}

        <Field label="Description (optional)" htmlFor="package-description" error={errors.description?.message}>
          <Textarea id="package-description" rows={2} maxLength={500} {...register("description")} />
        </Field>

        {pkg && (
          <Controller
            control={control}
            name="isActive"
            render={({ field }) => (
              <Checkbox
                id="package-active"
                label="Offered"
                description="Only offered packages can be ordered"
                checked={field.value ?? true}
                onChange={(e) => field.onChange(e.target.checked)}
              />
            )}
          />
        )}

        <fieldset className="flex flex-col gap-2">
          <legend className="text-label font-medium text-ink">Tests in the package *</legend>
          <SearchInput value={testSearch} onChange={setTestSearch} placeholder="Filter tests" label="Filter tests" />
          {errors.testIds?.message && <p className="text-caption text-critical">{errors.testIds.message}</p>}
        </fieldset>
        <Controller
          control={control}
          name="testIds"
          render={({ field }) => {
            const selected = field.value ?? [];
            return (
              <div className="flex max-h-64 flex-col gap-2 overflow-y-auto rounded-md border border-border p-3">
                {(tests.data?.data ?? []).map((t) => (
                  <Checkbox
                    key={t.id}
                    id={`package-test-${t.id}`}
                    label={t.name}
                    description={`${t.code} · ${formatMoney(t.basePrice * 100)} on its own`}
                    checked={selected.includes(t.id)}
                    onChange={(e) => field.onChange(e.target.checked ? [...selected, t.id] : selected.filter((id) => id !== t.id))}
                  />
                ))}
                {tests.data?.data.length === 0 && <p className="text-label text-ink-muted">No test matches.</p>}
                <p className="text-caption text-ink-muted">{selected.length} selected</p>
              </div>
            );
          }}
        />
      </form>
    </Dialog>
  );
}

export function PackagesMasterPage() {
  const canManage = usePermission("lab.packages.manage");
  const list = useListState();
  const packages = useLabPackages(list.query);
  const [editing, setEditing] = useState<LabPackage | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  const columns: Column<LabPackage>[] = [
    { key: "code", header: "Code", cell: (p) => <span className="font-mono text-ink">{p.code}</span> },
    { key: "name", header: "Package", cell: (p) => <span className="font-medium text-ink">{p.name}</span> },
    { key: "tests", header: "Tests", numeric: true, cell: (p) => p.testCount },
    { key: "price", header: "Package price", numeric: true, cell: (p) => <span className="font-mono">{formatMoney(p.priceMinor)}</span> },
    {
      key: "separate",
      header: "Tests on their own",
      numeric: true,
      cell: (p) => <span className="font-mono text-ink-muted">{formatMoney(p.testsTotalMinor)}</span>,
    },
    {
      key: "status",
      header: "Status",
      cell: (p) => <StatusPill tone={p.isActive ? "success" : "neutral"}>{p.isActive ? "Offered" : "Not offered"}</StatusPill>,
    },
    ...(canManage
      ? [
          {
            key: "actions",
            header: "Action",
            cell: (p: LabPackage) => (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setEditing(p);
                  setDialogOpen(true);
                }}
              >
                Edit package
              </Button>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Lab packages"
        description="Panels such as a full body checkup: several tests ordered together and billed at one package price."
        actions={
          <div className="flex items-center gap-2">
            <Link href="/lab" className={buttonClass("ghost", "md")}>
              Back to worklist
            </Link>
            {canManage && (
              <Button
                onClick={() => {
                  setEditing(null);
                  setDialogOpen(true);
                }}
              >
                <Plus size={20} aria-hidden /> Add package
              </Button>
            )}
          </div>
        }
      />

      <div className="w-full sm:w-80">
        <SearchInput value={list.search} onChange={list.setSearch} placeholder="Search package name or code" label="Search packages" />
      </div>

      <DataTable
        rows={packages.data?.data}
        columns={columns}
        rowKey={(p) => p.id}
        caption="Lab packages"
        emptyMessage="No lab packages yet."
        loading={packages.isPending}
        error={packages.error?.message}
        pagination={packages.data && { ...packages.data.meta, onPageChange: list.setPage }}
      />

      {dialogOpen && <PackageDialog pkg={editing} open={dialogOpen} onClose={() => setDialogOpen(false)} />}
    </div>
  );
}
