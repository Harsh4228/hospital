"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Dialog } from "@/shared/components/dialog";
import { Checkbox, Field, Input, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatMoney } from "@/shared/lib/format";
import { applyApiErrors } from "@/shared/lib/forms";
import { toast } from "@/shared/lib/toast";
import { useChart, useCreateGroup, useCreateLedger } from "../hooks/use-accounts";
import { groupSchema, ledgerSchema, ledgerToBody, type LedgerFormInput, type LedgerFormValues } from "../schemas/accounts-schemas";
import { NATURE_LABELS, NATURES, type AccountGroup, type AccountLedger, type AccountNature } from "../types";
import type { z } from "zod";

export function balanceText(minor: number) {
  if (minor === 0) return formatMoney(0);
  return `${formatMoney(Math.abs(minor))} ${minor > 0 ? "Dr" : "Cr"}`;
}

function AddGroupDialog({ onClose }: { onClose: () => void }) {
  const create = useCreateGroup();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<z.input<typeof groupSchema>, unknown, z.output<typeof groupSchema>>({ resolver: zodResolver(groupSchema), defaultValues: { code: "", name: "", nature: "" as AccountNature } });
  const submit = handleSubmit((values) => {
    setFormError(null);
    create.mutate(values, {
      onSuccess: (g) => {
        toast(`Group ${g.name} added`);
        onClose();
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["code", "name", "nature"])),
    });
  });
  return (
    <Dialog
      open
      onClose={onClose}
      title="Add account group"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="group-form" disabled={create.isPending}>
            Add group
          </Button>
        </>
      }
    >
      <form id="group-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Group not added">
            {formError}
          </Alert>
        )}
        <Field label="Code" htmlFor="group-code" required error={errors.code?.message}>
          <Input id="group-code" className="font-mono" invalid={!!errors.code} {...register("code")} />
        </Field>
        <Field label="Name" htmlFor="group-name" required error={errors.name?.message}>
          <Input id="group-name" invalid={!!errors.name} {...register("name")} />
        </Field>
        <Field label="Nature" htmlFor="group-nature" required error={errors.nature?.message}>
          <Select id="group-nature" invalid={!!errors.nature} {...register("nature")}>
            <option value="">Choose</option>
            {NATURES.map((n) => (
              <option key={n} value={n}>
                {NATURE_LABELS[n]}
              </option>
            ))}
          </Select>
        </Field>
      </form>
    </Dialog>
  );
}

function AddLedgerDialog({ groups, onClose }: { groups: AccountGroup[]; onClose: () => void }) {
  const create = useCreateLedger();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<LedgerFormInput, unknown, LedgerFormValues>({
    resolver: zodResolver(ledgerSchema),
    defaultValues: { groupId: "", code: "", name: "", cashOrBank: false, opening: "", openingSide: "DEBIT" },
  });
  const submit = handleSubmit((values) => {
    setFormError(null);
    create.mutate(ledgerToBody(values), {
      onSuccess: (l) => {
        toast(`Ledger ${l.name} added`);
        onClose();
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["groupId", "code", "name"])),
    });
  });
  return (
    <Dialog
      open
      onClose={onClose}
      title="Add ledger"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="ledger-form" disabled={create.isPending}>
            Add ledger
          </Button>
        </>
      }
    >
      <form id="ledger-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Ledger not added">
            {formError}
          </Alert>
        )}
        <Field label="Group" htmlFor="ledger-group" required error={errors.groupId?.message}>
          <Select id="ledger-group" invalid={!!errors.groupId} {...register("groupId")}>
            <option value="">Choose</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} ({NATURE_LABELS[g.nature]})
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Code" htmlFor="ledger-code" required error={errors.code?.message}>
            <Input id="ledger-code" className="font-mono" invalid={!!errors.code} {...register("code")} />
          </Field>
          <Field label="Name" htmlFor="ledger-name" required error={errors.name?.message}>
            <Input id="ledger-name" invalid={!!errors.name} {...register("name")} />
          </Field>
          <Field label="Opening balance (₹)" htmlFor="ledger-opening" error={errors.opening?.message}>
            <Input id="ledger-opening" inputMode="decimal" className="font-mono" invalid={!!errors.opening} {...register("opening")} />
          </Field>
          <Field label="Balance side" htmlFor="ledger-side">
            <Select id="ledger-side" {...register("openingSide")}>
              <option value="DEBIT">Debit</option>
              <option value="CREDIT">Credit</option>
            </Select>
          </Field>
        </div>
        <Checkbox id="ledger-cash" label="Cash or bank account" {...register("cashOrBank")} />
      </form>
    </Dialog>
  );
}

export function ChartOfAccountsPage() {
  const canManage = usePermission("accounts.vouchers.manage");
  const chart = useChart();
  const [adding, setAdding] = useState<"group" | "ledger" | null>(null);
  const groups = chart.data?.groups ?? [];
  const ledgers = groups.flatMap((g) => g.ledgers);

  const columns: Column<AccountLedger>[] = [
    { key: "code", header: "Code", sortValue: (l) => l.code, cell: (l) => <span className="font-mono">{l.code}</span> },
    {
      key: "name",
      header: "Ledger",
      sortValue: (l) => l.name,
      cell: (l) => (
        <Link href={`/accounts/ledgers/${l.id}`} className="font-medium text-primary hover:underline">
          {l.name}
        </Link>
      ),
    },
    { key: "group", header: "Group", sortValue: (l) => l.groupName, cell: (l) => l.groupName },
    { key: "nature", header: "Nature", cell: (l) => NATURE_LABELS[l.nature] },
    { key: "opening", header: "Opening balance", numeric: true, cell: (l) => <span className="font-mono">{balanceText(l.openingBalanceMinor)}</span> },
    { key: "status", header: "Status", cell: (l) => (l.isActive ? (l.cashOrBank ? "Cash or bank" : "In use") : "Not in use") },
  ];

  return (
    <>
      <PageHeader
        title="Chart of accounts"
        description="Account groups and their ledgers. Open a ledger for its statement."
        actions={
          canManage && (
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setAdding("group")}>
                <Plus size={18} aria-hidden /> Add group
              </Button>
              <Button onClick={() => setAdding("ledger")} disabled={groups.length === 0}>
                <Plus size={18} aria-hidden /> Add ledger
              </Button>
            </div>
          )
        }
      />
      <DataTable caption="Ledgers" columns={columns} rows={chart.data ? ledgers : undefined} rowKey={(l) => l.id} loading={chart.isPending} error={chart.error?.message} emptyMessage="No ledgers yet." />
      {adding === "group" && <AddGroupDialog onClose={() => setAdding(null)} />}
      {adding === "ledger" && <AddLedgerDialog groups={groups} onClose={() => setAdding(null)} />}
    </>
  );
}
