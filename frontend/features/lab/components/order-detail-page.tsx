"use client";

import Link from "next/link";
import { useState } from "react";
import { Alert } from "@/shared/components/alert";
import { Button, buttonClass } from "@/shared/components/button";
import { Dialog } from "@/shared/components/dialog";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/skeleton";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDateTime } from "@/shared/lib/format";
import { ApiError } from "@/shared/lib/api-client";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { PatientHeader } from "@/features/patients";
import {
  useCancelLabOrder,
  useCollectSample,
  useCorrectResult,
  useEnterResults,
  useLabOrder,
  useVerifyLabOrder,
} from "../hooks/use-lab";
import {
  LAB_FLAG_INFO,
  LAB_ORDER_STATUS_INFO,
  LAB_SAMPLE_TYPE_LABELS,
  LAB_SOURCE_LABELS,
  type LabResultFlag,
  type LabSampleType,
} from "../types";
import { awaitingOutsideReport, OutsourceDialog, outsourceCandidates, ReceiveOutsourcedDialog } from "./outsource-dialogs";
import { ResultsEntryForm } from "./results-entry-form";
import { SampleBarcodeDialog } from "./sample-barcode-dialog";

// Titles for the refusals staff can act on; anything else shows the server's message.
const ACTION_ERROR_TITLES: Record<string, string> = {
  SAME_PERSON_VERIFY: "Someone else must verify these results",
  RESULTS_INCOMPLETE: "Some tests have no results yet",
  STALE_RECORD: "This order changed while you had it open",
  INVALID_RESULT: "Could not save the results",
  RESULT_SUPERSEDED: "That value was already corrected",
  OUTSOURCE_PENDING: "Waiting for the outside lab report",
};

function ActionError({ error, fallbackTitle }: { error: Error | null; fallbackTitle: string }) {
  if (!error) return null;
  const title = (error instanceof ApiError && ACTION_ERROR_TITLES[error.code]) || fallbackTitle;
  return (
    <Alert tone="critical" title={title}>
      {error.message}
    </Alert>
  );
}

export function OrderDetailPage({ orderId }: { orderId: string }) {
  const { hospital } = useSessionInfo();
  const orderQuery = useLabOrder(orderId);

  // Permissions
  const canCreate = usePermission("lab.orders.create");
  const canCollect = usePermission("lab.samples.collect");
  const canEnter = usePermission("lab.results.enter");
  const canVerify = usePermission("lab.results.verify");
  const canOutsource = usePermission("lab.outsource.manage");

  // Dialog states
  const [outsourceOpen, setOutsourceOpen] = useState(false);
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [barcodeOpen, setBarcodeOpen] = useState(false);
  const [resultsEntryOpen, setResultsEntryOpen] = useState(false);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [correctOpen, setCorrectOpen] = useState(false);
  const [correctTarget, setCorrectTarget] = useState<{ id: string; name: string; currentValue: string } | null>(null);
  const [correctedValue, setCorrectedValue] = useState("");
  const [correctionReason, setCorrectionReason] = useState("");

  // Mutations
  const collectMutation = useCollectSample();
  const cancelMutation = useCancelLabOrder();
  const enterMutation = useEnterResults();
  const verifyMutation = useVerifyLabOrder();
  const correctMutation = useCorrectResult();

  if (orderQuery.isPending) return <PageSkeleton variant="patient" />;
  if (orderQuery.isError) {
    return (
      <Alert tone="critical" title="Could not load lab order">
        {orderQuery.error.message}
      </Alert>
    );
  }
  if (!orderQuery.data) return null;

  const order = orderQuery.data;
  const statusInfo = LAB_ORDER_STATUS_INFO[order.status];
  const sample = order.samples[0];

  const handleCollect = (sampleType: LabSampleType) => {
    collectMutation.mutate(
      {
        id: order.id,
        version: order.version,
        body: { sampleType },
      },
      {
        onSuccess: () => {
          setBarcodeOpen(false);
          toast("Sample collected");
        },
      },
    );
  };

  const handleCancel = () => {
    if (!cancelReason.trim()) return;
    cancelMutation.mutate(
      {
        id: order.id,
        version: order.version,
        body: { reason: cancelReason.trim() },
      },
      {
        onSuccess: () => {
          setCancelOpen(false);
          toast("Lab order cancelled");
        },
      },
    );
  };

  const handleVerify = () => {
    verifyMutation.mutate(
      { id: order.id, version: order.version },
      {
        onSuccess: () => {
          setVerifyOpen(false);
          toast("Results verified and released");
        },
      },
    );
  };

  const handleCorrect = () => {
    if (!correctTarget || !correctedValue.trim() || !correctionReason.trim()) return;
    correctMutation.mutate(
      {
        id: order.id,
        version: order.version,
        body: {
          resultId: correctTarget.id,
          value: correctedValue.trim(),
          reason: correctionReason.trim(),
        },
      },
      {
        onSuccess: () => {
          setCorrectOpen(false);
          setCorrectTarget(null);
          setCorrectedValue("");
          setCorrectionReason("");
          toast("Result corrected");
        },
      },
    );
  };

  return (
    <div className="space-y-6">
      {/* Every patient screen shows who the patient is and their allergies. */}
      <PatientHeader patientId={order.patientId} />
      <PageHeader
        title="Lab order"
        description={`${order.orderNumber} · ordered ${formatDateTime(order.createdAt, hospital.timezone)} · ${LAB_SOURCE_LABELS[order.source] ?? order.source}`}
        actions={
          <div className="flex items-center gap-2">
            <StatusPill tone={statusInfo.tone}>{statusInfo.label}</StatusPill>

            {order.billId && (
              <Link href={`/billing/${order.billId}`} className={buttonClass("secondary", "md")}>
                View bill
              </Link>
            )}

            {order.status === "ORDERED" && canCollect && (
              <Button variant="primary" onClick={() => setBarcodeOpen(true)}>
                Collect sample
              </Button>
            )}

            {sample && (
              <Button variant="secondary" onClick={() => setBarcodeOpen(true)}>
                Sample label
              </Button>
            )}

            {(order.status === "COLLECTED" || order.status === "RESULT_ENTERED") && canEnter && (
              <Button variant="primary" onClick={() => setResultsEntryOpen(true)}>
                {order.status === "RESULT_ENTERED" ? "Edit results" : "Enter results"}
              </Button>
            )}

            {canOutsource && outsourceCandidates(order).length > 0 && (
              <Button variant="secondary" onClick={() => setOutsourceOpen(true)}>
                Send to outside lab
              </Button>
            )}

            {canOutsource && awaitingOutsideReport(order).length > 0 && (
              <Button variant="secondary" onClick={() => setReceiveOpen(true)}>
                Record report received
              </Button>
            )}

            {order.status === "RESULT_ENTERED" && canVerify && (
              <Button variant="primary" onClick={() => setVerifyOpen(true)} disabled={verifyMutation.isPending}>
                Verify results
              </Button>
            )}

            {order.status === "VERIFIED" && (
              <Link href={`/lab/orders/${order.id}/report`} className={buttonClass("primary", "md")}>
                Print report
              </Link>
            )}

            {order.status === "ORDERED" && canCreate && (
              <Button variant="ghost" onClick={() => setCancelOpen(true)}>
                Cancel order
              </Button>
            )}
          </div>
        }
      />

      <ActionError error={collectMutation.error} fallbackTitle="Could not record the sample" />

      {order.hasCritical && (
        <Alert tone="critical" title="Critical result">
          At least one result is in the critical range. Tell the doctor now.
        </Alert>
      )}

      {order.status === "CANCELLED" && (
        <Alert tone="info" title="Order cancelled">
          This order was cancelled. Reason: {order.cancelReason || "No reason given."}
        </Alert>
      )}

      {/* The order and its sample; the patient is in the banner above. */}
      <div className="grid grid-cols-1 gap-4 rounded-lg border border-border bg-surface p-5 md:grid-cols-2">
        <div>
          <div className="text-caption font-semibold uppercase text-ink-muted">Ordered by</div>
          <div className="mt-1 text-body text-ink">{order.orderingDoctorName || "No doctor (walk-in)"}</div>
          {order.verifiedAt && (
            <div className="text-label text-ink-muted">Verified {formatDateTime(order.verifiedAt, hospital.timezone)}</div>
          )}
        </div>

        <div>
          <div className="text-caption font-semibold uppercase text-ink-muted">Sample</div>
          {sample ? (
            <div className="mt-1 space-y-0.5">
              <div className="text-body text-ink">
                {LAB_SAMPLE_TYPE_LABELS[sample.sampleType as LabSampleType] ?? sample.sampleType}
                <span className="ml-2 font-mono text-label text-ink-muted">{sample.sampleNumber}</span>
              </div>
              <div className="text-caption text-ink-muted">
                Collected {formatDateTime(sample.collectedAt, hospital.timezone)} by {sample.collectedBy?.name ?? "staff"}
              </div>
            </div>
          ) : (
            <div className="mt-1 text-label text-ink-muted">Not collected yet.</div>
          )}
        </div>
      </div>

      {/* Results / Test Items Section */}
      <div className="space-y-4">
        <h3 className="text-section-title font-semibold text-ink">Tests and results</h3>

        {order.items.map((item) => (
          <div key={item.id} className="rounded-lg border border-border bg-surface overflow-hidden">
            <div className="flex items-center justify-between border-b border-border bg-surface-sunken px-4 py-3">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-semibold text-body text-ink">{item.testName}</span>
                <StatusPill tone={LAB_ORDER_STATUS_INFO[item.status].tone}>
                  {LAB_ORDER_STATUS_INFO[item.status].label}
                </StatusPill>
                {item.packageName && <span className="text-caption text-ink-muted">Part of {item.packageName}</span>}
              </div>
            </div>

            {item.outsource && (
              <div className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b border-border px-4 py-2 text-label text-ink-muted">
                <StatusPill tone={item.outsource.receivedAt ? "success" : item.outsource.overdue ? "critical" : "warning"}>
                  {item.outsource.receivedAt ? "Outside report received" : item.outsource.overdue ? "Outside lab overdue" : "At outside lab"}
                </StatusPill>
                <span>
                  Sent to <span className="text-ink">{item.outsource.labName}</span>{" "}
                  <span className="font-mono">{formatDateTime(item.outsource.sentAt, hospital.timezone)}</span>
                </span>
                {item.outsource.expectedAt && (
                  <span>
                    Expected by <span className="font-mono">{formatDateTime(item.outsource.expectedAt, hospital.timezone)}</span>
                  </span>
                )}
                {item.outsource.reference && (
                  <span>
                    Reference <span className="font-mono text-ink">{item.outsource.reference}</span>
                  </span>
                )}
                {item.outsource.receivedAt && (
                  <span>
                    Received <span className="font-mono">{formatDateTime(item.outsource.receivedAt, hospital.timezone)}</span>
                  </span>
                )}
              </div>
            )}

            {item.results.length === 0 ? (
              <div className="p-6 text-center text-label text-ink-muted italic">
                {order.status === "ORDERED"
                  ? "Results can be entered once the sample is collected."
                  : "No results recorded yet."}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border bg-surface-sunken/40 text-caption font-semibold uppercase text-ink-muted">
                      <th className="px-4 py-2.5">Parameter</th>
                      <th className="px-4 py-2.5">Value</th>
                      <th className="px-4 py-2.5">Unit</th>
                      <th className="px-4 py-2.5">Normal range</th>
                      <th className="px-4 py-2.5">Flag</th>
                      <th className="px-4 py-2.5">Notes</th>
                      {order.status === "VERIFIED" && canVerify && <th className="px-4 py-2.5 text-right">Action</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {item.results.map((res) => {
                      const flagInfo = res.flag ? LAB_FLAG_INFO[res.flag as LabResultFlag] : null;
                      const isCritical = res.flag === "LL" || res.flag === "HH";

                      return (
                        <tr key={res.id} className={isCritical ? "bg-critical-soft/20" : undefined}>
                          <td className="px-4 py-3">
                            <span className="font-medium text-ink">{res.parameterName}</span>
                            {res.isCorrected && (
                              <div className="text-caption text-warning italic">
                                Corrected{res.previousValue ? ` from ${res.previousValue}` : ""} (Reason: {res.correctionReason})
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 font-mono font-semibold text-body">
                            <span className={isCritical ? "text-critical underline" : undefined}>{res.value}</span>
                          </td>
                          <td className="px-4 py-3 text-label text-ink-muted">{res.unit || "—"}</td>
                          <td className="px-4 py-3 font-mono text-label text-ink-muted">
                            {res.referenceRange || "—"}
                          </td>
                          <td className="px-4 py-3">
                            {flagInfo ? (
                              <StatusPill tone={flagInfo.tone}>{flagInfo.label}</StatusPill>
                            ) : (
                              <span className="text-caption text-ink-muted">Normal</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-label text-ink-muted">{res.notes || "—"}</td>
                          {order.status === "VERIFIED" && canVerify && (
                            <td className="px-4 py-3 text-right">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  setCorrectTarget({ id: res.id, name: res.parameterName, currentValue: res.value });
                                  setCorrectedValue(res.value);
                                  setCorrectionReason("");
                                  setCorrectOpen(true);
                                }}
                              >
                                Correct
                              </Button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ))}
      </div>

      {outsourceOpen && <OutsourceDialog order={order} open={outsourceOpen} onClose={() => setOutsourceOpen(false)} />}
      {receiveOpen && <ReceiveOutsourcedDialog order={order} open={receiveOpen} onClose={() => setReceiveOpen(false)} />}

      {/* Sample Barcode Dialog */}
      <SampleBarcodeDialog
        open={barcodeOpen}
        onOpenChange={setBarcodeOpen}
        sampleNumber={sample?.sampleNumber}
        patientName={order.patientName}
        uhid={order.uhid}
        defaultSampleType={sample ? (sample.sampleType as LabSampleType) : "BLOOD"}
        onCollect={handleCollect}
        isCollecting={collectMutation.isPending}
      />

      {/* Results Entry Dialog */}
      <Dialog
        open={resultsEntryOpen}
        onClose={() => setResultsEntryOpen(false)}
        title="Enter results"
      >
        <ActionError error={enterMutation.error} fallbackTitle="Could not save the results" />
        <ResultsEntryForm
          order={order}
          onCancel={() => setResultsEntryOpen(false)}
          isSubmitting={enterMutation.isPending}
          onSubmit={(results) => {
            enterMutation.mutate(
              {
                id: order.id,
                version: order.version,
                body: { results },
              },
              {
                onSuccess: () => {
                  setResultsEntryOpen(false);
                  toast("Results saved");
                },
              },
            );
          }}
        />
      </Dialog>

      {/* Verify dialog: releasing results makes them the official report */}
      <Dialog
        open={verifyOpen}
        onClose={() => setVerifyOpen(false)}
        title={`Verify ${order.orderNumber}?`}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setVerifyOpen(false)} disabled={verifyMutation.isPending}>
              Back
            </Button>
            <Button onClick={handleVerify} disabled={verifyMutation.isPending}>
              {verifyMutation.isPending ? "Verifying…" : "Verify and release"}
            </Button>
          </div>
        }
      >
        <div className="space-y-3 py-2">
          <ActionError error={verifyMutation.error} fallbackTitle="Could not verify the results" />
          <p className="text-body">
            The results become the official report for {order.patientName}, and the ordering doctor can see them. A released result can only be changed
            by a correction with a reason.
          </p>
        </div>
      </Dialog>

      {/* Cancel Order Dialog */}
      <Dialog
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title="Cancel lab order"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setCancelOpen(false)} disabled={cancelMutation.isPending}>
              Back
            </Button>
            <Button
              variant="danger"
              onClick={handleCancel}
              disabled={!cancelReason.trim() || cancelMutation.isPending}
            >
              {cancelMutation.isPending ? "Cancelling…" : "Cancel order"}
            </Button>
          </div>
        }
      >
        <div className="space-y-3 py-2">
          <ActionError error={cancelMutation.error} fallbackTitle="Could not cancel the order" />
          <p className="text-label text-ink-muted">
            Are you sure you want to cancel order <strong>{order.orderNumber}</strong>?
          </p>
          <div>
            <label htmlFor="cancel-reason-input" className="block text-label font-medium text-ink mb-1">
              Reason *
            </label>
            <textarea
              id="cancel-reason-input"
              aria-label="Reason for cancelling"
              required
              rows={3}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Why the order is cancelled"
              className="w-full rounded border border-border bg-surface p-2 text-body"
            />
          </div>
        </div>
      </Dialog>

      {/* Correct Result Dialog */}
      <Dialog
        open={correctOpen}
        onClose={() => setCorrectOpen(false)}
        title="Correct a verified result"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setCorrectOpen(false)} disabled={correctMutation.isPending}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={handleCorrect}
              disabled={!correctedValue.trim() || !correctionReason.trim() || correctMutation.isPending}
            >
              {correctMutation.isPending ? "Saving…" : "Save correction"}
            </Button>
          </div>
        }
      >
        {correctTarget && (
          <div className="space-y-4 py-2">
            <ActionError error={correctMutation.error} fallbackTitle="Could not save the correction" />
            <p className="text-label text-ink-muted">
              Correcting parameter: <strong>{correctTarget.name}</strong>
            </p>
            <div>
              <label htmlFor="corrected-value-input" className="block text-label font-medium text-ink mb-1">
                Corrected value *
              </label>
              <input
                id="corrected-value-input"
                aria-label="Corrected value"
                type="text"
                required
                value={correctedValue}
                onChange={(e) => setCorrectedValue(e.target.value)}
                className="w-full rounded border border-border bg-surface p-2 text-body font-mono"
              />
            </div>
            <div>
              <label htmlFor="correction-reason-input" className="block text-label font-medium text-ink mb-1">
                Reason for the correction *
              </label>
              <textarea
                id="correction-reason-input"
                aria-label="Reason for the correction"
                required
                rows={3}
                value={correctionReason}
                onChange={(e) => setCorrectionReason(e.target.value)}
                placeholder="e.g. Sample re-tested on dilution / clerical error in entry"
                className="w-full rounded border border-border bg-surface p-2 text-body"
              />
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
