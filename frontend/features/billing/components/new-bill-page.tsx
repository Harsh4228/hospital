"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import { PatientPicker, type PickedPatient } from "@/features/patients";
import { Button } from "@/shared/components/button";
import { Combobox } from "@/shared/components/combobox";
import { Field, Input } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { PanelLoader } from "@/shared/components/skeleton";
import { toast } from "@/shared/lib/toast";
import { useCreateBill, usePatientTariff, useTariff, useTariffs } from "../hooks/use-billing";
import { PATIENT_CATEGORY_LABELS, PAYER_KIND_LABELS, type TariffRate } from "../types";
import { BillEditor } from "./bill-editor";
import { shareLabel } from "./tariffs-page";

const toRates = (rates: TariffRate[] | undefined) => new Map((rates ?? []).map((r) => [r.serviceId, r.priceMinor]));

// Which rate list the bill uses. The patient's category picks one; billing staff may choose another
// with a reason, which is kept on the bill.
function useTariffChoice(patientId: string) {
  const byCategory = usePatientTariff(patientId);
  const [chosenId, setChosenId] = useState("");
  const [reason, setReason] = useState("");
  const chosen = useTariff(chosenId);
  const defaultId = byCategory.data?.tariff?.id ?? "";
  const overridden = chosenId !== "" && chosenId !== defaultId;
  const rates = useMemo(
    () => (overridden ? toRates(chosen.data?.rates) : toRates(byCategory.data?.tariff?.rates)),
    [overridden, chosen.data?.rates, byCategory.data?.tariff?.rates],
  );
  return { byCategory, chosenId, setChosenId, reason, setReason, overridden, rates };
}

function TariffChoice({ choice, reasonError }: { choice: ReturnType<typeof useTariffChoice>; reasonError: string | null }) {
  const tariffs = useTariffs({ page: 1, pageSize: 100, active: "true" });
  const info = choice.byCategory.data;
  const fallback = info?.tariff;
  const options = tariffs.data?.data ?? [];
  if (choice.byCategory.isPending) return <PanelLoader label="Finding the patient's tariff" />;
  if (options.length === 0 && !fallback) return null;

  return (
    <fieldset className="grid gap-3 rounded-md border border-border bg-ground p-3 sm:grid-cols-2">
      <legend className="sr-only">Tariff</legend>
      <Field
        label="Billed on"
        htmlFor="bill-tariff"
        hint={
          info
            ? `${PATIENT_CATEGORY_LABELS[info.category]} patient: ${fallback ? `${fallback.name} by default` : "master prices by default"}`
            : undefined
        }
      >
        <Combobox
          id="bill-tariff"
          value={choice.chosenId || (fallback?.id ?? "")}
          onChange={(v) => choice.setChosenId(v === (fallback?.id ?? "") ? "" : v)}
          loading={tariffs.isPending}
          placeholder="Type a tariff or company"
          emptyMessage="No tariff matches."
          selectedLabel={fallback?.name}
          options={[
            { value: "", label: "Master prices", caption: "The hospital's own prices" },
            ...options.map((t) => ({
              value: t.id,
              label: t.name,
              caption:
                t.payerKind !== "SELF"
                  ? `${t.payerKind === "CORPORATE" && t.corporate?.name ? t.corporate.name : PAYER_KIND_LABELS[t.payerKind]} covers ${shareLabel(t.payerShareBasisPoints)}`
                  : "Patient pays all",
            })),
          ]}
        />
      </Field>
      {choice.overridden ? (
        <Field label="Why a different tariff" htmlFor="bill-tariff-reason" required error={reasonError ?? undefined} hint="Kept on the bill">
          <Input id="bill-tariff-reason" value={choice.reason} invalid={!!reasonError} onChange={(e) => choice.setReason(e.target.value)} />
        </Field>
      ) : (
        fallback &&
        fallback.payerKind !== "SELF" && (
          <p className="self-center text-label text-ink-muted">
            {fallback.payerName ?? PAYER_KIND_LABELS[fallback.payerKind]} covers {shareLabel(fallback.payerShareBasisPoints)} of the bill; the patient pays the rest.
          </p>
        )
      )}
    </fieldset>
  );
}

function NewBillForm({ patientId }: { patientId: string }) {
  const router = useRouter();
  const create = useCreateBill();
  const choice = useTariffChoice(patientId);
  const [reasonError, setReasonError] = useState<string | null>(null);

  return (
    <BillEditor
      submitLabel="Save draft bill"
      submitting={create.isPending}
      rates={choice.rates}
      onSubmit={(body, { onError }) => {
        const reason = choice.reason.trim();
        if (choice.overridden && !reason) {
          setReasonError("Give the reason for the tariff");
          return;
        }
        setReasonError(null);
        create.mutate(
          { ...body, patientId, tariffId: choice.chosenId || null, tariffOverrideReason: choice.overridden ? reason : null },
          {
            onSuccess: (bill) => {
              toast("Draft bill saved");
              router.push(`/billing/${bill.id}`);
            },
            onError,
          },
        );
      }}
    >
      <TariffChoice choice={choice} reasonError={reasonError} />
    </BillEditor>
  );
}

// A new draft bill. Started from a patient's record the page shows their banner (patientHeader);
// from the Bills page the patient is chosen first.
export function NewBillPage({ patientId, patientHeader }: { patientId?: string; patientHeader?: ReactNode }) {
  const [picked, setPicked] = useState<PickedPatient | null>(null);
  const forPatient = patientId ?? picked?.id;

  return (
    <>
      {patientId && patientHeader}
      <PageHeader title="New bill" description="Saved as a draft. The bill number is given when you finalise it." />
      {!forPatient ? (
        <PatientPicker title="Who is the bill for?" onPick={setPicked} />
      ) : (
        <>
          {picked && (
            <p className="flex flex-wrap items-center gap-2">
              For <span className="font-semibold">{picked.fullName}</span> <span className="font-mono text-label text-ink-muted">{picked.mrn}</span>
              <Button variant="ghost" size="sm" onClick={() => setPicked(null)}>
                Change patient
              </Button>
            </p>
          )}
          <NewBillForm key={forPatient} patientId={forPatient} />
        </>
      )}
    </>
  );
}
