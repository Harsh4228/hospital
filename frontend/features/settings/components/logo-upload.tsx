"use client";

import { ImageUp, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Field } from "@/shared/components/field";
import { formatFileSize } from "@/shared/lib/format";
import { toast } from "@/shared/lib/toast";
import { useRemoveLogo, useUploadLogo } from "../hooks/use-settings";
import type { Hospital } from "../types";

// Same limit as the API (settings.service.ts LOGO_MAX_BYTES). The API also checks the type by
// the file's contents; this check only saves a round trip.
export const LOGO_MAX_BYTES = 1024 * 1024;
const LOGO_TYPES = ["image/png", "image/jpeg"];

export function checkLogoFile(file: File): string | null {
  if (!LOGO_TYPES.includes(file.type)) return "Choose a PNG or JPEG image.";
  if (file.size > LOGO_MAX_BYTES) return `The logo is ${formatFileSize(file.size)}. Choose an image of 1 MB or less.`;
  return null;
}

// Hospital logo: shown on every print and on the public website.
export function LogoUpload({ hospital, canEdit }: { hospital: Hospital; canEdit: boolean }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const upload = useUploadLogo();
  const remove = useRemoveLogo();

  // The preview URL is made when a file is chosen and released when it is replaced or cleared.
  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview);
  }, [preview]);

  const clear = () => {
    setFile(null);
    setPreview(null);
    if (inputRef.current) inputRef.current.value = "";
  };

  const choose = (chosen: File | null) => {
    setProblem(null);
    upload.reset();
    if (!chosen) return clear();
    const error = checkLogoFile(chosen);
    if (error) {
      clear();
      return setProblem(error);
    }
    setFile(chosen);
    setPreview(URL.createObjectURL(chosen));
  };

  const save = () => {
    if (!file) return setProblem("Choose a logo file first.");
    upload.mutate(file, {
      onSuccess: () => {
        clear();
        toast("Logo uploaded");
      },
    });
  };

  const shown = preview ?? hospital.logoUrl;
  const error = problem ?? upload.error?.message ?? remove.error?.message ?? null;

  return (
    <section aria-labelledby="logo-heading" className="grid gap-4 rounded-md border border-border bg-surface p-4 sm:p-6 lg:grid-cols-[240px_1fr]">
      <div>
        <h2 id="logo-heading" className="text-section-title">
          Logo
        </h2>
        <p className="text-label text-ink-muted">Printed at the top of bills, receipts and reports, and shown on the public website.</p>
      </div>
      <div className="flex flex-col gap-4">
        {error && (
          <Alert tone="critical" title="Logo not saved">
            {error}
          </Alert>
        )}
        <div className="flex h-24 w-56 items-center justify-center rounded-sm border border-border bg-ground p-2">
          {shown ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={shown} alt={preview ? "Preview of the new logo" : `${hospital.name} logo`} className="max-h-full max-w-full object-contain" />
          ) : (
            <span className="text-label text-ink-muted">No logo yet</span>
          )}
        </div>
        {canEdit && (
          <>
            <Field label="Logo image" htmlFor="logo-file" hint="PNG or JPEG, up to 1 MB. A wide logo on a white or clear background prints best.">
              <input
                ref={inputRef}
                id="logo-file"
                type="file"
                accept="image/png,image/jpeg"
                onChange={(e) => choose(e.target.files?.[0] ?? null)}
                className="text-label file:mr-3 file:rounded-sm file:border file:border-border-strong file:bg-surface file:px-3 file:py-2 file:font-semibold file:text-primary"
              />
            </Field>
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={save} disabled={!file || upload.isPending}>
                <ImageUp size={18} aria-hidden /> {upload.isPending ? "Uploading…" : "Upload logo"}
              </Button>
              {file && (
                <Button variant="secondary" onClick={clear}>
                  Keep current logo
                </Button>
              )}
              {hospital.logoUrl && !file && (
                <Button variant="ghost" disabled={remove.isPending} onClick={() => remove.mutate(undefined, { onSuccess: () => toast("Logo removed") })}>
                  <Trash2 size={18} aria-hidden /> Remove logo
                </Button>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
