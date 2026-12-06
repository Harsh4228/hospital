"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { PackageCheck, Undo2, XCircle } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button, buttonClass } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DataTable, type Column } from "@/shared/components/data-table";
import { DetailList, DetailRow } from "@/shared/components/detail-list";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/skeleton";
import { StatusPill } from "@/shared/components/status-pill";
import { useMinimumLoading } from "@/shared/hooks/use-minimum-loading";
import { usePermission } from "@/shared/hooks/use-permission";
import { ApiError } from "@/shared/lib/api-client";
import { formatDateTime, formatMoney } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { allergyWarningsOf, saleErrorOf } from "../api/pharmacy-api";
import { useCancelIndent, useDispenseIndent, useIndent } from "../hooks/use-pharmacy";
import {
  allergyMatches,
  cancelIndentSchema,
  indentDispenseSchema,
  indentDispenseToBody,
  linePrice,
  sumPrices,
  type CancelIndentValues,
  type IndentDispenseValues,
} from "../schemas/pharmacy-schemas";
import { INDENT_STATUS, type AllergyWarning, type PharmacyIndentDetail, type PharmacyIndentLineDetail } from "../types";
import { AllergyOverride, mergeWarnings } from "./allergy-override";
import { IndentPatient } from "./indent-patient";

export function IndentDetailPage({ indentId }: { indentId: string }) {
  const { hospital } = useSessionInfo();
  const canDispense = usePermission("pharmacy.dispense");
  const canWithdraw = usePermission("pharmacy.indents.create");
  const canReturn = usePermission("pharmacy.returns.create");
  const canReadSales = usePermission("pharmacy.read");
  const indent = useIndent(indentId);
  const showLoading = useMinimumLoading(indent.isPending);
  const [withdrawing, setWithdrawing] = useState(false);

  if (showLoading || indent.isPending) return <PageSkeleton variant="patient" />;
  if (indent.isError) {
    const missing = indent.error instanceof ApiError && indent.error.status === 404;
    return (
      <Alert tone={missing ? "warning" : "critical"} title={missing ? "Indent not found" : "Indent could not load"}>
        {missing ? "Go back to Ward indents and choose it again." : indent.error.message}
      </Alert>
    );
  }

  const i = indent.data;
  const money = (minor: number) => formatMoney(minor, hospital.currency);
  const isOpen = i.status === "REQUESTED";
  const returnable = i.status === "DISPENSED" && i.saleId && i.lines.some((l) => l.dispensedQuantity > l.returnedQuantity);

  const columns: Column<PharmacyIndentLineDetail>[] = [
    {
      key: "medicine",
      header: "Medicine",
      cell: (l) => (
        <span>
          <span className="font-medium">{l.medicineName}</span>
          <span className="block text-label text-ink-muted">
            {[l.strength, l.form].filter(Boolean).join(" · ")}
            {l.note && <> · {l.note}</>}
          </span>
        </span>
      ),
    },
    { key: "asked", header: "Asked", numeric: true, cell: (l) => `${l.quantity} ${l.unit}` },
    ...(isOpen
      ? [
          {
            key: "stock",
            header: "In date in stock",
            numeric: true,
            cell: (l: PharmacyIndentLineDetail) => <span className={l.availableQuantity < l.quantity ? "font-semibold text-warning" : ""}>{l.availableQuantity}</span>,
          },
        ]
      : [
          { key: "given", header: "Given", numeric: true, cell: (l: PharmacyIndentLineDetail) => l.dispensedQuantity },
          { key: "back", header: "Returned", numeric: true, cell: (l: PharmacyIndentLineDetail) => l.returnedQuantity },
        ]),
  ];

  return (
    <div className="flex flex-col gap-6">
      <IndentPatient patient={i} />
      <PageHeader
        title={`Ward indent ${i.indentNumber}`}
        description={`From ${i.wardName}, asked ${formatDateTime(i.createdAt, hospital.timezone)}${i.requestedByName ? ` by ${i.requestedByName}` : ""}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone={INDENT_STATUS[i.status].tone}>{INDENT_STATUS[i.status].label}</StatusPill>
            {isOpen && canWithdraw && (
              <Button variant="secondary" onClick={() => setWithdrawing(true)}>
                <XCircle size={18} aria-hidden /> Withdraw indent
              </Button>
            )}
            {returnable && canReturn && (
              <Link href={`/pharmacy/indents/${i.id}/return`} className={buttonClass("secondary")}>
                <Undo2 size={18} aria-hidden /> Record ward return
              </Link>
            )}
          </div>
        }
      />

      <div className="grid items-start gap-4 lg:grid-cols-[1fr_2fr]">
        <Card title="Request">
          <DetailList>
            <DetailRow label="Admission">
              <span className="font-mono">{i.admissionNumber}</span>
            </DetailRow>
            <DetailRow label="Ward and bed">
              {i.wardName}, bed <span className="font-mono">{i.bedCode}</span>
            </DetailRow>
            <DetailRow label="Note">{i.note ?? <span className="text-ink-muted">None</span>}</DetailRow>
            {i.dispensedAt && (
              <DetailRow label="Dispensed">
                <span className="font-mono">{formatDateTime(i.dispensedAt, hospital.timezone)}</span>
                {i.dispensedByName && <> by {i.dispensedByName}</>}
              </DetailRow>
            )}
            {i.saleNumber && (
              <DetailRow label="Sale">
                {canReadSales && i.saleId ? (
                  <Link href={`/pharmacy/sales/${i.saleId}`} className="font-mono text-primary hover:underline">
                    {i.saleNumber}
                  </Link>
                ) : (
                  <span className="font-mono">{i.saleNumber}</span>
                )}
              </DetailRow>
            )}
            {i.totalMinor != null && (
              <DetailRow label="On the running bill">
                <span className="font-mono">{money(i.totalMinor)}</span>
              </DetailRow>
            )}
            {i.cancelledAt && (
              <DetailRow label="Withdrawn">
                <span className="font-mono">{formatDateTime(i.cancelledAt, hospital.timezone)}</span>
                {i.cancelledByName && <> by {i.cancelledByName}</>}: {i.cancelReason}
              </DetailRow>
            )}
          </DetailList>
        </Card>
        <DataTable caption={`Medicines on ${i.indentNumber}`} columns={columns} rows={i.lines} rowKey={(l) => l.id} />
      </div>

      {isOpen && canDispense && <DispenseIndentForm key={i.version} indent={i} />}
      {canWithdraw && <WithdrawDialog indent={i} open={withdrawing} onClose={() => setWithdrawing(false)} />}
    </div>
  );
}

// The pharmacist gives up to what the ward asked for on each line; it starts at what is in date
// in stock. The API picks batches first expiry first and checks stock and allergies again.
function DispenseIndentForm({ indent }: { indent: PharmacyIndentDetail }) {
  const { hospital } = useSessionInfo();
  const dispense = useDispenseIndent(indent.id);
  const [apiWarnings, setApiWarnings] = useState<AllergyWarning[] | null>(null);
  const [formError, setFormError] = useState<{ title: string; message: string } | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<IndentDispenseValues>({
    resolver: zodResolver(indentDispenseSchema),
    defaultValues: {
      note: "",
      allergyOverrideReason: "",
      prescriberName: "",
      prescriberRegistrationNumber: "",
      lines: indent.lines.map((l) => ({ indentLineId: l.id, asked: l.quantity, quantity: String(Math.min(l.quantity, l.availableQuantity)) })),
    },
  });
  const values = useWatch({ control, name: "lines" });
  const money = (minor: number) => formatMoney(minor, hospital.currency);

  const given = (idx: number) => {
    const qty = Number(values[idx]?.quantity);
    return Number.isInteger(qty) && qty > 0 ? qty : 0;
  };
  const localWarnings: AllergyWarning[] = indent.lines.flatMap((l, idx) => {
    const allergens = given(idx) > 0 ? allergyMatches(indent.allergies, { name: l.medicineName, genericName: l.genericName }) : [];
    return allergens.length > 0 ? [{ medicineId: l.medicineId, medicine: l.medicineName, allergens }] : [];
  });
  const warnings = mergeWarnings(localWarnings, apiWarnings);
  const totals = sumPrices(indent.lines.flatMap((l, idx) => (given(idx) > 0 ? [linePrice(given(idx), l.unitPriceMinor, l.taxPercent)] : [])));

  const onSubmit = handleSubmit((form) => {
    setFormError(null);
    if (warnings.length > 0 && !form.allergyOverrideReason) {
      setError("allergyOverrideReason", { message: "Give the reason to dispense anyway" });
      return;
    }
    dispense.mutate(indentDispenseToBody(form, indent.version), {
      onSuccess: (res) => toast(`${res.indentNumber}: medicines dispensed to ${res.wardName}`),
      onError: (error) => {
        const fromApi = allergyWarningsOf(error);
        if (fromApi) {
          setApiWarnings(fromApi);
          return;
        }
        setFormError(saleErrorOf(error));
      },
    });
  });

  const listError = errors.lines?.message ?? errors.lines?.root?.message;

  return (
    <Card title="Dispense to the ward" description="Batches are taken first to expire first. Enter 0 to leave a medicine out.">
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="critical" title={formError.title}>
            {formError.message}
          </Alert>
        )}
        <ul aria-label="Medicines to give" className="flex flex-col divide-y divide-border">
          {indent.lines.map((l, idx) => {
            const e = errors.lines?.[idx]?.quantity?.message;
            return (
              <li key={l.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className="min-w-0 flex-1">
                  <label htmlFor={`give-${idx}`} className="block font-semibold">
                    {l.medicineName}
                  </label>
                  <span className="block text-label text-ink-muted">
                    Asked {l.quantity} {l.unit} ·{" "}
                    <span className={l.availableQuantity < l.quantity ? "font-semibold text-warning" : ""}>{l.availableQuantity} in date in stock</span> ·{" "}
                    <span className="font-mono">{money(l.unitPriceMinor)}</span> + {l.taxPercent}% GST
                  </span>
                </span>
                <span className="flex flex-col items-end gap-1">
                  <Input id={`give-${idx}`} inputMode="numeric" className="w-24 text-right font-mono" invalid={!!e} aria-describedby={`give-${idx}-hint`} {...register(`lines.${idx}.quantity`)} />
                  <span id={`give-${idx}-hint`} className={`text-caption ${e ? "text-critical" : "text-ink-muted"}`}>
                    {e ?? `Up to ${l.quantity}`}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
        {listError && <p className="text-label font-medium text-critical">{listError}</p>}

        {warnings.length > 0 && (
          <AllergyOverride warnings={warnings} confirmedByApi={apiWarnings !== null} reason={register("allergyOverrideReason")} error={errors.allergyOverrideReason?.message} />
        )}

        <fieldset className="grid gap-3 rounded-md border border-border p-3 sm:grid-cols-2">
          <legend className="px-1 text-label font-medium text-ink">Prescriber, for scheduled medicines</legend>
          <p className="text-label text-ink-muted sm:col-span-2">Needed only when the indent has a Schedule H, H1, X or NDPS medicine; it goes in the controlled-drug register.</p>
          <Field label="Prescriber's name" htmlFor="indent-prescriber" error={errors.prescriberName?.message}>
            <Input id="indent-prescriber" invalid={!!errors.prescriberName} {...register("prescriberName")} />
          </Field>
          <Field label="Registration number" htmlFor="indent-prescriber-reg" error={errors.prescriberRegistrationNumber?.message}>
            <Input id="indent-prescriber-reg" className="font-mono" invalid={!!errors.prescriberRegistrationNumber} {...register("prescriberRegistrationNumber")} />
          </Field>
        </fieldset>

        <Field label="Note" htmlFor="indent-dispense-note" error={errors.note?.message}>
          <Input id="indent-dispense-note" invalid={!!errors.note} {...register("note")} />
        </Field>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
          <p>
            To the running bill{" "}
            <span className="font-mono font-semibold" aria-label="Total">
              {money(totals.totalMinor)}
            </span>
            <span className="block text-label text-ink-muted">Includes GST of {money(totals.taxMinor)}.</span>
          </p>
          <Button type="submit" disabled={dispense.isPending}>
            <PackageCheck size={18} aria-hidden /> {dispense.isPending ? "Dispensing…" : "Dispense medicines"}
          </Button>
        </div>
      </form>
    </Card>
  );
}

function WithdrawDialog({ indent, open, onClose }: { indent: PharmacyIndentDetail; open: boolean; onClose: () => void }) {
  const cancel = useCancelIndent(indent.id);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CancelIndentValues>({ resolver: zodResolver(cancelIndentSchema), defaultValues: { reason: "" } });
  const close = () => {
    reset();
    cancel.reset();
    onClose();
  };
  const onSubmit = handleSubmit((values) =>
    cancel.mutate(
      { version: indent.version, reason: values.reason },
      {
        onSuccess: (res) => {
          toast(`${res.indentNumber} withdrawn`);
          close();
        },
      },
    ),
  );

  return (
    <Dialog
      open={open}
      onClose={close}
      title={`Withdraw ${indent.indentNumber}?`}
      description="The pharmacy will not dispense it. Nothing goes on the bill."
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Keep indent
          </Button>
          <Button variant="danger" type="submit" form="withdraw-indent" disabled={cancel.isPending}>
            {cancel.isPending ? "Withdrawing…" : "Withdraw indent"}
          </Button>
        </>
      }
    >
      <form id="withdraw-indent" onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {cancel.isError && (
          <Alert tone="critical" title={saleErrorOf(cancel.error).title}>
            {cancel.error.message}
          </Alert>
        )}
        <Field label="Reason" htmlFor="withdraw-reason" required error={errors.reason?.message}>
          <Input id="withdraw-reason" invalid={!!errors.reason} {...register("reason")} />
        </Field>
      </form>
    </Dialog>
  );
}
