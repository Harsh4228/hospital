"use client";

import { FileText, Image as ImageIcon, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input, Select } from "@/shared/components/field";
import { usePermission } from "@/shared/hooks/use-permission";
import { ApiError, ensureSession } from "@/shared/lib/api-client";
import { formatDateTime, formatFileSize } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { patientsApi } from "../api/patients-api";
import { useDocuments, useRemoveDocument, useUploadDocument } from "../hooks/use-patients";
import { DOCUMENT_KIND_LABELS } from "../labels";
import { DOCUMENT_KINDS, type DocumentKind, type PatientDocument } from "../types";

const MAX_MB = 10;
const ACCEPT = "application/pdf,image/jpeg,image/png";

function UploadDialog({ patientId, open, onClose }: { patientId: string; open: boolean; onClose: () => void }) {
  const upload = useUploadDocument(patientId);
  const fileRef = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<DocumentKind>("PREVIOUS_REPORT");
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const close = () => {
    setTitle("");
    setFile(null);
    setProblem(null);
    upload.reset();
    onClose();
  };

  const submit = () => {
    if (!file) return setProblem("Choose a file to upload.");
    if (!title.trim()) return setProblem("Enter a title, for example “CBC report, March 2024”.");
    if (file.size > MAX_MB * 1024 * 1024) return setProblem(`The file is larger than ${MAX_MB} MB. Scan at a lower resolution.`);
    setProblem(null);
    upload.mutate({ kind, title: title.trim(), file }, { onSuccess: () => { close(); toast("Document uploaded"); } });
  };

  const error = problem ?? (upload.error instanceof ApiError ? upload.error.message : upload.error ? "Upload failed. Try again." : null);

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Upload document"
      description={`PDF, JPEG or PNG, up to ${MAX_MB} MB.`}
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={upload.isPending}>
            {upload.isPending ? "Uploading…" : "Upload document"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {error && <Alert tone="critical" title="Not uploaded">{error}</Alert>}
        <Field label="File" htmlFor="doc-file" required>
          <input
            ref={fileRef}
            id="doc-file"
            type="file"
            accept={ACCEPT}
            onChange={(e) => {
              const chosen = e.target.files?.[0] ?? null;
              setFile(chosen);
              if (chosen && !title) setTitle(chosen.name.replace(/\.[^.]+$/, ""));
            }}
            className="text-label file:mr-3 file:rounded-sm file:border file:border-border-strong file:bg-surface file:px-3 file:py-2 file:font-semibold file:text-primary"
          />
        </Field>
        <Field label="What is it?" htmlFor="doc-kind" required>
          <Select id="doc-kind" className="max-w-64" value={kind} onChange={(e) => setKind(e.target.value as DocumentKind)}>
            {DOCUMENT_KINDS.map((k) => (
              <option key={k} value={k}>
                {DOCUMENT_KIND_LABELS[k]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Title" htmlFor="doc-title" required>
          <Input id="doc-title" value={title} maxLength={160} onChange={(e) => setTitle(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}

export function DocumentsTab({ patientId }: { patientId: string }) {
  const { hospital } = useSessionInfo();
  const canUpload = usePermission("patients.documents.upload");
  const canRemove = usePermission("patients.documents.delete");
  const documents = useDocuments(patientId);
  const remove = useRemoveDocument(patientId);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState<PatientDocument | null>(null);

  const open = async (doc: PatientDocument) => {
    // The new tab cannot refresh an expired session, so make sure it is fresh first.
    const tab = window.open("about:blank", "_blank");
    await ensureSession().catch(() => undefined);
    if (tab) tab.location.href = patientsApi.documentFileUrl(patientId, doc.id);
  };

  const columns: Column<PatientDocument>[] = [
    {
      key: "title",
      header: "Document",
      sortKey: "title",
      sortValue: (d) => d.title,
      cell: (d) => (
        <button type="button" onClick={() => open(d)} className="flex items-center gap-2 text-left font-semibold text-primary hover:underline">
          {d.mimeType === "application/pdf" ? <FileText size={18} aria-hidden /> : <ImageIcon size={18} aria-hidden />}
          {d.title}
        </button>
      ),
    },
    { key: "kind", header: "Type", sortKey: "kind", sortValue: (d) => DOCUMENT_KIND_LABELS[d.kind], cell: (d) => DOCUMENT_KIND_LABELS[d.kind] },
    { key: "size", header: "Size", numeric: true, sortKey: "size", sortValue: (d) => d.sizeBytes, cell: (d) => formatFileSize(d.sizeBytes) },
    { key: "added", header: "Added", sortKey: "added", sortValue: (d) => d.createdAt, cell: (d) => <span className="font-mono text-label">{formatDateTime(d.createdAt, hospital.timezone)}</span> },
    { key: "by", header: "By", cell: (d) => d.uploadedBy?.name ?? "—" },
    ...(canRemove
      ? [
          {
            key: "actions",
            header: <span className="sr-only">Actions</span>,
            className: "text-right",
            cell: (d: PatientDocument) => (
              <Button variant="ghost" size="sm" onClick={() => setRemoving(d)}>
                Remove
              </Button>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="flex flex-col gap-4">
      {canUpload && (
        <div className="flex justify-end">
          <Button onClick={() => setUploading(true)}>
            <Upload size={18} aria-hidden /> Upload document
          </Button>
        </div>
      )}
      {documents.isError && <Alert tone="critical" title="Documents could not load">{documents.error.message}</Alert>}
      <DataTable caption="Documents" columns={columns} rows={documents.data} rowKey={(d) => d.id} loading={documents.isPending} emptyMessage="No documents yet." />

      {canUpload && <UploadDialog patientId={patientId} open={uploading} onClose={() => setUploading(false)} />}
      <Dialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title={`Remove “${removing?.title ?? ""}”?`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRemoving(null)}>
              Cancel
            </Button>
            <Button variant="danger" disabled={remove.isPending} onClick={() => removing && remove.mutate(removing.id, { onSuccess: () => { setRemoving(null); toast("Document removed"); } })}>
              Remove document
            </Button>
          </>
        }
      >
        <p>Use this only for a document uploaded to the wrong patient or by mistake. The file is kept for the record and the removal is logged.</p>
      </Dialog>
    </div>
  );
}
