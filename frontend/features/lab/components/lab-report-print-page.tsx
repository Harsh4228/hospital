"use client";

import { Fragment } from "react";
import { useHospital } from "@/features/settings";
import { Alert } from "@/shared/components/alert";
import { PrintLayout } from "@/shared/components/print-layout";
import { PageSkeleton } from "@/shared/components/skeleton";
import { formatAge, formatDateTime } from "@/shared/lib/format";
import { useLabOrder } from "../hooks/use-lab";
import { LAB_FLAG_INFO, type LabResultFlag } from "../types";

const GENDER_SHORT: Record<string, string> = {
  MALE: "Male",
  FEMALE: "Female",
  OTHER: "Other",
  UNKNOWN: "Unknown",
};

export function LabReportPrintPage({ orderId }: { orderId: string }) {
  const orderQuery = useLabOrder(orderId);
  const hospitalQuery = useHospital();

  if (orderQuery.isPending || hospitalQuery.isPending) return <PageSkeleton variant="patient" />;
  if (orderQuery.isError) {
    return (
      <Alert tone="critical" title="Could not load lab report">
        {orderQuery.error.message}
      </Alert>
    );
  }
  if (!orderQuery.data) return null;

  if (hospitalQuery.isError) {
    return (
      <Alert tone="critical" title="Hospital details could not load">
        {hospitalQuery.error.message}
      </Alert>
    );
  }

  const order = orderQuery.data;
  const hospital = hospitalQuery.data;

  const patient = order.patient;
  const sample = order.samples[0];

  return (
    <PrintLayout
      hospital={hospital}
      title="LABORATORY INVESTIGATION REPORT"
      subtitle={`Order ${order.orderNumber} · ${order.verifiedAt ? formatDateTime(order.verifiedAt) : "UNVERIFIED DRAFT"}`}
      backHref={`/lab/orders/${order.id}`}
      backLabel="Back to lab order"
    >
      <div className="flex flex-col gap-4 text-ink font-sans text-[10pt] leading-normal">
        {/* Patient Demographics & Sample Details Grid */}
        <div className="grid grid-cols-2 gap-4 border-b border-ink pb-3">
          <div className="flex flex-col gap-0.5">
            <div>
              <span className="font-semibold">Patient Name: </span>
              <span className="font-bold text-[11pt]">{order.patientName}</span>
            </div>
            <div>
              <span className="font-semibold">MRN (UHID): </span>
              <span className="font-mono font-semibold">{order.uhid}</span>
            </div>
            <div>
              <span className="font-semibold">Age / Sex: </span>
              <span>
                {formatAge(patient.dateOfBirth)} / {GENDER_SHORT[patient.gender] ?? patient.gender}
              </span>
            </div>
            {patient.phone && (
              <div>
                <span className="font-semibold">Contact: </span>
                <span className="font-mono">{patient.phone}</span>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-0.5 text-right">
            <div>
              <span className="font-semibold">Ref. Doctor: </span>
              <span className="font-semibold">{order.orderingDoctorName || "Self / Walk-in"}</span>
            </div>
            <div>
              <span className="font-semibold">Order No: </span>
              <span className="font-mono">{order.orderNumber}</span>
            </div>
            {sample && (
              <>
                <div>
                  <span className="font-semibold">Sample No: </span>
                  <span className="font-mono">{sample.sampleNumber} ({sample.sampleType})</span>
                </div>
                <div>
                  <span className="font-semibold">Collected: </span>
                  <span>{formatDateTime(sample.collectedAt)}</span>
                </div>
              </>
            )}
            <div>
              <span className="font-semibold">Reported: </span>
              <span>{order.verifiedAt ? formatDateTime(order.verifiedAt) : "Pending verification"}</span>
            </div>
          </div>
        </div>

        {/* Critical Panic Value Banner if present */}
        {order.hasCritical && (
          <div className="border-2 border-ink bg-surface-sunken p-2.5 text-center font-bold uppercase tracking-wider text-[10.5pt]">
            CRITICAL VALUE REPORTED — IMMEDIATE CLINICAL ATTENTION REQUIRED
          </div>
        )}

        {/* Investigation Results Table */}
        <div className="flex flex-col gap-2 border-b border-ink pb-4">
          <table className="w-full border-collapse text-left text-[9.5pt]">
            <thead>
              <tr className="border-b-2 border-ink font-bold uppercase text-[9pt]">
                <th className="py-2 pr-3">Investigation / Parameter</th>
                <th className="py-2 pr-3 w-32">Observed Value</th>
                <th className="py-2 pr-3 w-24">Unit</th>
                <th className="py-2 pr-3 w-40">Reference Interval</th>
                <th className="py-2 text-center w-20">Flag</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {order.items.map((item) => (
                <Fragment key={item.id}>
                  {/* Test Header Row if multi-test */}
                  <tr className="bg-surface-sunken font-bold">
                    <td colSpan={5} className="py-1 px-1 text-[10pt] uppercase tracking-wide">
                      {item.testName}
                    </td>
                  </tr>

                  {item.results.map((res) => {
                    const flagInfo = res.flag ? LAB_FLAG_INFO[res.flag as LabResultFlag] : null;
                    const isAbnormal = res.flag && res.flag !== "NORMAL";
                    const isCritical = res.flag === "LL" || res.flag === "HH";

                    return (
                      <tr key={res.id}>
                        <td className="py-2 pr-3 pl-3">
                          <div className="font-medium">{res.parameterName}</div>
                          {res.isCorrected && (
                            <div className="text-[8pt] italic text-ink-muted">
                              * Corrected{res.previousValue ? ` from ${res.previousValue}` : ""} (Reason: {res.correctionReason || "Not specified"})
                            </div>
                          )}
                          {res.notes && <div className="text-[8pt] text-ink-muted">{res.notes}</div>}
                        </td>
                        <td className="py-2 pr-3 font-mono">
                          <span className={isCritical ? "font-bold text-[11pt] underline" : isAbnormal ? "font-bold" : undefined}>
                            {res.value}
                          </span>
                        </td>
                        <td className="py-2 pr-3 text-ink-muted">{res.unit || "—"}</td>
                        <td className="py-2 pr-3 font-mono text-ink-muted">{res.referenceRange || "—"}</td>
                        <td className="py-2 text-center">
                          {flagInfo && isAbnormal ? (
                            <span className={`font-bold px-1.5 py-0.5 rounded text-[8.5pt] border ${isCritical ? "border-ink font-black" : "border-border-strong"}`}>
                              {flagInfo.label}
                            </span>
                          ) : (
                            <span className="text-ink-muted">Normal</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>

        {/* End of Report Disclaimer */}
        <div className="text-[8pt] text-ink-muted italic text-center pt-2">
          *** End of Laboratory Report. Results relate only to the specimen tested. Please correlate clinically. ***
        </div>

        {/* Signatures Block */}
        <div className="mt-16 grid grid-cols-2 pt-8">
          <div className="flex flex-col items-center text-center">
            <div className="w-48 border-b border-ink mb-1" />
            <div className="font-bold">Medical Lab Technologist</div>
            <div className="text-[8.5pt] text-ink-muted">Specimen Processing</div>
          </div>

          <div className="flex flex-col items-center text-center">
            <div className="w-48 border-b border-ink mb-1" />
            <div className="font-bold">Consultant Pathologist</div>
            <div className="text-[8.5pt] text-ink-muted">Verified & Approved</div>
          </div>
        </div>
      </div>
    </PrintLayout>
  );
}
