"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { DetailList, DetailRow } from "@/shared/components/detail-list";
import { Checkbox, Input } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/skeleton";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatMoney, minorToInput } from "@/shared/lib/format";
import { toast } from "@/shared/lib/toast";
import { useSetTariffRates, useTariff, useUpdateTariff } from "../hooks/use-billing";
import { parseRate } from "../schemas/tariff-schemas";
import { PATIENT_CATEGORY_LABELS, PAYER_KIND_LABELS, type TariffDetail } from "../types";
import { shareLabel } from "./tariffs-page";

// The service master as the rate editor needs it; the page passes it in from settings.
export interface RateService {
  id: string;
  code: string;
  name: string;
  category: string;
  priceMinor: number;
  isActive: boolean;
}

function Difference({ master, price }: { master: number; price: number | null }) {
  if (price === null || price === master) return <span className="text-ink-muted">Master price</span>;
  const pct = master === 0 ? null : Math.round(((price - master) / master) * 1000) / 10;
  const word = price < master ? "below" : "above";
  return (
    <span className="font-mono">
      {formatMoney(Math.abs(price - master))} {word}
      {pct !== null && <span className="text-ink-muted"> ({Math.abs(pct)}%)</span>}
    </span>
  );
}

function RatesEditor({ tariff, services, canManage }: { tariff: TariffDetail; services: RateService[]; canManage: boolean }) {
  const save = useSetTariffRates();
  // Text in each price box, by service id. Empty = master price.
  const initial = useMemo(() => new Map(tariff.rates.map((r) => [r.serviceId, minorToInput(r.priceMinor)])), [tariff.rates]);
  const [draft, setDraft] = useState<Map<string, string>>(initial);
  const [search, setSearch] = useState("");
  const [onlyPriced, setOnlyPriced] = useState(false);

  const parsed = services.map((s) => ({ service: s, text: draft.get(s.id) ?? "", result: parseRate(draft.get(s.id) ?? "") }));
  const invalid = parsed.filter((p) => !p.result.ok);
  const changed = parsed.filter((p) => (draft.get(p.service.id) ?? "") !== (initial.get(p.service.id) ?? "")).length;
  const term = search.trim().toLowerCase();
  const shown = parsed.filter(
    (p) => (!onlyPriced || p.text !== "") && (!term || p.service.name.toLowerCase().includes(term) || p.service.code.toLowerCase().includes(term)),
  );

  const submit = () => {
    const rates = parsed.flatMap((p) => (p.result.ok && p.result.priceMinor !== null ? [{ serviceId: p.service.id, priceMinor: p.result.priceMinor }] : []));
    save.mutate({ id: tariff.id, rates, version: tariff.version }, { onSuccess: () => toast(`Saved ${rates.length} rates on ${tariff.name}`) });
  };

  return (
    <section aria-labelledby="rates-title" className="flex flex-col gap-3 rounded-md border border-border bg-surface">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border p-4">
        <div>
          <h2 id="rates-title" className="text-section-title">
            Rates
          </h2>
          <p className="text-label text-ink-muted">Leave a box empty to bill the service at its master price.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <SearchInput label="Find a service" placeholder="Name or code" value={search} onChange={setSearch} />
          <Checkbox id="rates-only-priced" label="Only services with a rate" checked={onlyPriced} onChange={(e) => setOnlyPriced(e.target.checked)} />
        </div>
      </div>
      {save.error && (
        <div className="px-4">
          <Alert tone="critical" title="Rates not saved">
            {save.error.message}
          </Alert>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-left">
          <caption className="sr-only">Tariff rates by service</caption>
          <thead className="border-b border-border bg-surface-sunken text-label text-ink-muted">
            <tr>
              <th scope="col" className="px-4 py-2 font-medium">
                Service
              </th>
              <th scope="col" className="px-4 py-2 text-right font-medium">
                Master price
              </th>
              <th scope="col" className="px-4 py-2 font-medium">
                Price on this tariff
              </th>
              <th scope="col" className="px-4 py-2 font-medium">
                Difference
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {shown.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-ink-muted">
                  {services.length === 0 ? "No services in the service master yet." : "No service matches."}
                </td>
              </tr>
            )}
            {shown.map(({ service, text, result }) => (
              <tr key={service.id} className={service.isActive ? "" : "text-ink-muted"}>
                <td className="px-4 py-2">
                  <span className="flex flex-col">
                    <span className="font-medium">{service.name}</span>
                    <span className="font-mono text-caption text-ink-muted">
                      {service.code}
                      {!service.isActive && " · no longer in use"}
                    </span>
                  </span>
                </td>
                <td className="px-4 py-2 text-right font-mono">{formatMoney(service.priceMinor)}</td>
                <td className="px-4 py-2">
                  <Input
                    aria-label={`Price of ${service.name} on this tariff`}
                    inputMode="decimal"
                    placeholder={minorToInput(service.priceMinor)}
                    className="w-32 font-mono"
                    value={text}
                    disabled={!canManage}
                    invalid={!result.ok}
                    onChange={(e) => setDraft(new Map(draft).set(service.id, e.target.value))}
                  />
                  {!result.ok && <p className="mt-1 text-caption text-critical">Enter an amount like 450 or 450.50</p>}
                </td>
                <td className="px-4 py-2 text-label">
                  <Difference master={service.priceMinor} price={result.ok ? result.priceMinor : null} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {canManage && (
        <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 border-t border-border bg-surface p-4">
          <p className="text-label text-ink-muted">
            {invalid.length > 0 ? `${invalid.length} price${invalid.length === 1 ? " needs" : "s need"} fixing` : changed === 0 ? "No changes" : `${changed} change${changed === 1 ? "" : "s"} not saved`}
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" disabled={changed === 0 || save.isPending} onClick={() => setDraft(initial)}>
              Undo changes
            </Button>
            <Button disabled={changed === 0 || invalid.length > 0 || save.isPending} onClick={submit}>
              {save.isPending ? "Saving…" : "Save rates"}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

// One tariff: who it is for, and its price for each service next to the master price.
export function TariffRatesPage({ id, services, servicesLoading }: { id: string; services: RateService[] | undefined; servicesLoading: boolean }) {
  const canManage = usePermission("billing.tariffs.manage");
  const tariff = useTariff(id);
  const update = useUpdateTariff();
  if (tariff.isPending || servicesLoading) return <PageSkeleton />;
  if (tariff.isError) {
    return (
      <Alert tone="critical" title="The tariff could not load">
        {tariff.error.message}
      </Alert>
    );
  }
  const t = tariff.data;
  const toggle = () =>
    update.mutate({ id: t.id, isActive: !t.isActive, version: t.version }, { onSuccess: () => toast(t.isActive ? `${t.name} switched off` : `${t.name} in use again`) });

  return (
    <>
      <p>
        <Link href="/billing/tariffs" className="text-label text-primary hover:underline">
          All tariffs
        </Link>
      </p>
      <PageHeader
        title={t.name}
        description="New bills for these patients use the prices below. Bills already made keep their prices."
        actions={
          canManage && (
            <Button variant="secondary" disabled={update.isPending} onClick={toggle}>
              {t.isActive ? "Switch off" : "Use again"}
            </Button>
          )
        }
      />
      <div className="rounded-md border border-border bg-surface p-4">
        <DetailList>
          <DetailRow label="Code">
            <span className="font-mono">{t.code}</span>
          </DetailRow>
          <DetailRow label="Status">
            <StatusPill tone={t.isActive ? "success" : "neutral"}>{t.isActive ? "In use" : "Switched off"}</StatusPill>
          </DetailRow>
          <DetailRow label="Who pays">
            {t.payerKind === "CORPORATE" && t.corporate?.name ? t.corporate.name : PAYER_KIND_LABELS[t.payerKind]}
            {t.payerKind !== "SELF" && ` covers ${shareLabel(t.payerShareBasisPoints)}, the patient pays the rest`}
          </DetailRow>
          <DetailRow label="Default for">
            {t.categories.length === 0 ? "No category: chosen by hand on a bill" : t.categories.map((c) => PATIENT_CATEGORY_LABELS[c]).join(", ")}
          </DetailRow>
          {t.note && <DetailRow label="Note">{t.note}</DetailRow>}
        </DetailList>
      </div>
      <RatesEditor key={t.version} tariff={t} services={services ?? []} canManage={canManage} />
    </>
  );
}
