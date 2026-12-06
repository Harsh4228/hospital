"use client";

import { Card } from "@/shared/components/card";
import { formatFileSize } from "@/shared/lib/format";
import { insuranceApi } from "../api/insurance-api";
import type { InsuranceDocument } from "../types";

export function DocumentsCard({ documents }: { documents: InsuranceDocument[] }) {
  if (documents.length === 0) return null;
  return (
    <Card title="Documents">
      <ul className="flex flex-col divide-y divide-border">
        {documents.map((d) => (
          <li key={d.id} className="flex flex-wrap justify-between gap-2 py-2">
            <a className="text-primary underline" href={insuranceApi.documentFileUrl(d.id)} target="_blank" rel="noreferrer">
              {d.title}
            </a>
            <span className="text-label text-ink-muted">{`${d.fileName}, ${formatFileSize(d.sizeBytes)}`}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
