"use client";

import { useState } from "react";
import { Button } from "@/shared/components/button";
import { Dialog } from "@/shared/components/dialog";
import { LAB_SAMPLE_TYPES, type LabSampleType } from "../types";

export function SampleBarcodeDialog({
  open,
  onOpenChange,
  sampleNumber,
  patientName,
  uhid,
  defaultSampleType = "BLOOD",
  onCollect,
  isCollecting = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sampleNumber?: string | null;
  patientName: string;
  uhid: string;
  defaultSampleType?: LabSampleType;
  onCollect?: (sampleType: LabSampleType) => void;
  isCollecting?: boolean;
}) {
  const [selectedType, setSelectedType] = useState<LabSampleType>(defaultSampleType);

  const handlePrint = () => {
    window.print();
  };

  const footer = sampleNumber ? (
    <>
      <Button variant="ghost" onClick={() => onOpenChange(false)}>
        Close
      </Button>
      <Button variant="primary" onClick={handlePrint}>
        Print Label
      </Button>
    </>
  ) : (
    <>
      <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={isCollecting}>
        Cancel
      </Button>
      <Button
        variant="primary"
        onClick={() => onCollect?.(selectedType)}
        disabled={isCollecting}
      >
        {isCollecting ? "Collecting…" : "Collect & Print Label"}
      </Button>
    </>
  );

  return (
    <Dialog
      open={open}
      onClose={() => onOpenChange(false)}
      title={sampleNumber ? "Sample Barcode Label" : "Collect Sample"}
      footer={footer}
    >
      <div className="space-y-4 py-2">
        {!sampleNumber && onCollect ? (
          <div>
            <label htmlFor="sample-type-select" className="block text-label font-medium text-ink mb-1.5">
              Select Sample Specimen Type
            </label>
            <select
              id="sample-type-select"
              aria-label="Select Sample Specimen Type"
              value={selectedType}
              onChange={(e) => setSelectedType(e.target.value as LabSampleType)}
              className="w-full rounded-md border border-border bg-surface px-3 py-2 text-body text-ink"
            >
              {LAB_SAMPLE_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {/* Barcode Label Container (optimized for label printers 50x25mm / 2x1 inch) */}
        <div className="rounded-lg border-2 border-dashed border-border-strong bg-surface-sunken p-4 text-center">
          <div className="text-caption font-semibold uppercase tracking-wider text-ink-muted">
            Hospital Laboratory Specimen
          </div>
          <div className="mt-1 font-mono text-vital font-bold tracking-widest text-ink">
            {sampleNumber || "PREVIEW"}
          </div>
          <div className="mt-1 text-label font-medium text-ink">{patientName}</div>
          <div className="flex justify-center gap-4 text-caption text-ink-muted mt-1">
            <span>UHID: {uhid}</span>
            <span>Type: {sampleNumber ? defaultSampleType : selectedType}</span>
          </div>
          {/* Visual Simulated Barcode */}
          <div className="mt-3 flex justify-center items-center h-8 gap-0.5 bg-surface p-1.5 rounded border border-border">
            {Array.from({ length: 36 }).map((_, i) => (
              <div
                key={i}
                className={`h-full ${i % 3 === 0 ? "w-1 bg-ink" : i % 2 === 0 ? "w-0.5 bg-ink" : "w-0.5 bg-transparent"}`}
              />
            ))}
          </div>
        </div>
      </div>
    </Dialog>
  );
}
