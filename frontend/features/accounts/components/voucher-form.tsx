"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Field, Input, Select } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { ContentSkeleton } from "@/shared/components/skeleton";
import { formatMoney, todayIn } from "@/shared/lib/format";
import { applyApiErrors } from "@/shared/lib/forms";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useChart, useCreateVoucher } from "../hooks/use-accounts";
import { lineTotals, voucherSchema, voucherToBody, type VoucherFormInput, type VoucherFormValues } from "../schemas/accounts-schemas";
import { TYPE_LABELS, VOUCHER_TYPES, type AccountLedger } from "../types";

const emptyLine = { ledgerId: "", debit: "", credit: "", note: "" };

export function VoucherForm({ ledgers, today, onPosted }: { ledgers: AccountLedger[]; today: string; onPosted: () => void }) {
  const create = useCreateVoucher();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<VoucherFormInput, unknown, VoucherFormValues>({
    resolver: zodResolver(voucherSchema),
    defaultValues: { type: "JOURNAL", voucherDate: today, narration: "", lines: [emptyLine, emptyLine] },
  });
  const { fields, append, remove } = useFieldArray({ control, name: "lines" });
  const lines = useWatch({ control, name: "lines" });
  const totals = lineTotals(lines);
  const balanced = totals.debitMinor === totals.creditMinor;

  const submit = handleSubmit((values) => {
    setFormError(null);
    create.mutate(voucherToBody(values), {
      onSuccess: (v) => {
        toast(`Voucher ${v.voucherNumber} posted`);
        onPosted();
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["type", "voucherDate", "narration"])),
    });
  });

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {formError && (
        <Alert tone="warning" title="Voucher not posted">
          {formError}
        </Alert>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Type" htmlFor="voucher-type" required>
          <Select id="voucher-type" {...register("type")}>
            {VOUCHER_TYPES.map((t) => (
              <option key={t} value={t}>
                {TYPE_LABELS[t]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Date" htmlFor="voucher-date" required error={errors.voucherDate?.message}>
          <DatePicker id="voucher-date" max={today} className="font-mono" invalid={!!errors.voucherDate} {...register("voucherDate")} />
        </Field>
        <Field label="Narration" htmlFor="voucher-narration" required error={errors.narration?.message}>
          <Input id="voucher-narration" invalid={!!errors.narration} {...register("narration")} />
        </Field>
      </div>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-label font-medium">Lines</legend>
        {fields.map((f, i) => (
          <div key={f.id} className="grid items-end gap-3 sm:grid-cols-[2fr_1fr_1fr_2fr_auto]">
            <Field label={`Line ${i + 1} ledger`} htmlFor={`line-${i}-ledger`} error={errors.lines?.[i]?.ledgerId?.message}>
              <Select id={`line-${i}-ledger`} invalid={!!errors.lines?.[i]?.ledgerId} {...register(`lines.${i}.ledgerId`)}>
                <option value="">Choose</option>
                {ledgers.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name} ({l.code})
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={`Line ${i + 1} debit (₹)`} htmlFor={`line-${i}-debit`} error={errors.lines?.[i]?.debit?.message}>
              <Input id={`line-${i}-debit`} inputMode="decimal" className="font-mono" invalid={!!errors.lines?.[i]?.debit} {...register(`lines.${i}.debit`)} />
            </Field>
            <Field label={`Line ${i + 1} credit (₹)`} htmlFor={`line-${i}-credit`} error={errors.lines?.[i]?.credit?.message}>
              <Input id={`line-${i}-credit`} inputMode="decimal" className="font-mono" invalid={!!errors.lines?.[i]?.credit} {...register(`lines.${i}.credit`)} />
            </Field>
            <Field label={`Line ${i + 1} note`} htmlFor={`line-${i}-note`}>
              <Input id={`line-${i}-note`} {...register(`lines.${i}.note`)} />
            </Field>
            <Button variant="ghost" onClick={() => remove(i)} disabled={fields.length <= 2} aria-label={`Remove line ${i + 1}`}>
              <Trash2 size={18} aria-hidden />
            </Button>
          </div>
        ))}
        <div>
          <Button variant="secondary" size="sm" onClick={() => append(emptyLine)} disabled={fields.length >= 50}>
            <Plus size={16} aria-hidden /> Add line
          </Button>
        </div>
      </fieldset>
      <p className={`font-mono text-label ${balanced ? "text-ink-muted" : "text-critical"}`} aria-live="polite">
        Debits {formatMoney(totals.debitMinor)}, credits {formatMoney(totals.creditMinor)}
        {balanced ? "" : `: off by ${formatMoney(Math.abs(totals.debitMinor - totals.creditMinor))}`}
      </p>
      {errors.lines?.root?.message && <p className="text-caption text-critical">{errors.lines.root.message}</p>}
      {errors.lines?.message && <p className="text-caption text-critical">{errors.lines.message}</p>}
      <div>
        <Button type="submit" disabled={create.isPending}>
          Post voucher
        </Button>
      </div>
    </form>
  );
}

export function NewVoucherPage() {
  const router = useRouter();
  const session = useSessionInfo();
  const chart = useChart();
  const ledgers = (chart.data?.groups ?? []).flatMap((g) => g.ledgers).filter((l) => l.isActive);
  return (
    <>
      <PageHeader title="Post voucher" description="Receipt, payment, journal or contra. Total debits must equal total credits." />
      {chart.isPending ? (
        <ContentSkeleton />
      ) : chart.error ? (
        <Alert tone="warning" title="Ledgers not loaded">
          {chart.error.message}
        </Alert>
      ) : (
        <VoucherForm ledgers={ledgers} today={todayIn(session.hospital.timezone)} onPosted={() => router.push("/accounts/vouchers")} />
      )}
    </>
  );
}
