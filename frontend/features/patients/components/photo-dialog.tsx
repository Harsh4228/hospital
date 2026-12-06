"use client";

import { Camera, RotateCcw, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Dialog } from "@/shared/components/dialog";
import { ApiError } from "@/shared/lib/api-client";
import { toast } from "@/shared/lib/toast";
import { useUploadPhoto } from "../hooks/use-patients";

// Takes the patient's photo with the desk webcam, or uses a picture from a file. The frame is
// cropped square and saved as a JPEG of at most 600 px, well under the 2 MB limit.
export function PhotoDialog({ patientId, patientName, open, onClose }: { patientId: string; patientName: string; open: boolean; onClose: () => void }) {
  const upload = useUploadPhoto(patientId);
  const video = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [shot, setShot] = useState<{ blob: Blob; url: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!open || shot) return;
    let active: MediaStream | null = null;
    let cancelled = false;
    navigator.mediaDevices
      ?.getUserMedia({ video: { width: { ideal: 960 }, height: { ideal: 720 } }, audio: false })
      .then((s) => {
        if (cancelled) return s.getTracks().forEach((t) => t.stop());
        active = s;
        setStream(s);
        if (video.current) video.current.srcObject = s;
      })
      .catch(() => setProblem("No camera is available. Choose a photo from a file instead."));
    return () => {
      cancelled = true;
      active?.getTracks().forEach((t) => t.stop());
      setStream(null);
    };
  }, [open, shot]);

  useEffect(() => () => {
    if (shot) URL.revokeObjectURL(shot.url);
  }, [shot]);

  const squareJpeg = (source: CanvasImageSource, width: number, height: number) =>
    new Promise<Blob | null>((resolve) => {
      const side = Math.min(width, height);
      const size = Math.min(600, side);
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      canvas.getContext("2d")?.drawImage(source, (width - side) / 2, (height - side) / 2, side, side, 0, 0, size, size);
      canvas.toBlob(resolve, "image/jpeg", 0.85);
    });

  const capture = async () => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const blob = await squareJpeg(v, v.videoWidth, v.videoHeight);
    if (blob) setShot({ blob, url: URL.createObjectURL(blob) });
  };

  const fromFile = async (file: File | undefined) => {
    if (!file) return;
    if (!["image/jpeg", "image/png"].includes(file.type)) return setProblem("Use a JPEG or PNG picture.");
    const bitmap = await createImageBitmap(file);
    const blob = await squareJpeg(bitmap, bitmap.width, bitmap.height);
    if (blob) setShot({ blob, url: URL.createObjectURL(blob) });
    setProblem(null);
  };

  const close = () => {
    setShot(null);
    setProblem(null);
    upload.reset();
    onClose();
  };

  const save = () => {
    if (!shot) return;
    upload.mutate(shot.blob, {
      onSuccess: () => {
        close();
        toast("Photo saved");
      },
    });
  };

  const error = problem ?? (upload.error instanceof ApiError ? upload.error.message : upload.error ? "The photo was not saved. Try again." : null);

  return (
    <Dialog
      open={open}
      onClose={close}
      title={`Photo of ${patientName}`}
      description="Face the camera, in good light, without a mask or cap."
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          {shot ? (
            <Button onClick={save} disabled={upload.isPending}>
              {upload.isPending ? "Saving…" : "Save photo"}
            </Button>
          ) : (
            <Button onClick={capture} disabled={!stream}>
              <Camera size={18} aria-hidden /> Take photo
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col items-center gap-3">
        {error && <Alert tone="warning" title="Photo">{error}</Alert>}
        <div className="grid aspect-square w-full max-w-72 place-items-center overflow-hidden rounded-md border border-border bg-surface-sunken">
          {shot ? (
            // eslint-disable-next-line @next/next/no-img-element -- a local blob preview
            <img src={shot.url} alt="Photo to save" className="size-full object-cover" />
          ) : (
            <video ref={video} autoPlay playsInline muted aria-label="Camera preview" className="size-full object-cover" />
          )}
        </div>
        <div className="flex gap-2">
          {shot && (
            <Button variant="ghost" size="sm" onClick={() => setShot(null)}>
              <RotateCcw size={16} aria-hidden /> Take again
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={() => fileRef.current?.click()}>
            <Upload size={16} aria-hidden /> Choose a file
          </Button>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png" className="sr-only" aria-label="Photo file" onChange={(e) => fromFile(e.target.files?.[0])} />
        </div>
      </div>
    </Dialog>
  );
}
