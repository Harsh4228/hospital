"use client";

import { Eraser } from "lucide-react";
import { useRef, useState, type PointerEvent } from "react";
import { Button } from "./button";

// SignaturePad: the patient signs with a finger, stylus or mouse. Calls onChange with a PNG data
// URL after each stroke, or null when cleared. Black ink on a white pad in both themes,
// so the saved image reads the same in the night-shift theme.
//
//   <SignaturePad label="Patient's signature" onChange={(png) => setValue("signaturePng", png)} />
export function SignaturePad({ label, onChange, invalid }: { label: string; onChange: (png: string | null) => void; invalid?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [signed, setSigned] = useState(false);

  const point = (e: PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - rect.left) / rect.width) * e.currentTarget.width, y: ((e.clientY - rect.top) / rect.height) * e.currentTarget.height };
  };

  const start = (e: PointerEvent<HTMLCanvasElement>) => {
    const ctx = e.currentTarget.getContext("2d");
    if (!ctx) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    const { x, y } = point(e);
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    // Fixed black on white, not theme tokens: the saved image must print the same in any theme.
    ctx.strokeStyle = "black";
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const ctx = e.currentTarget.getContext("2d");
    const { x, y } = point(e);
    ctx?.lineTo(x, y);
    ctx?.stroke();
  };

  const end = () => {
    if (!drawing.current || !canvas.current) return;
    drawing.current = false;
    setSigned(true);
    onChange(canvas.current.toDataURL("image/png"));
  };

  const clear = () => {
    const c = canvas.current;
    c?.getContext("2d")?.clearRect(0, 0, c.width, c.height);
    setSigned(false);
    onChange(null);
  };

  return (
    <div className="flex flex-col gap-2">
      <canvas
        ref={canvas}
        width={600}
        height={180}
        role="img"
        aria-label={`${label}${signed ? ", signed" : ", not signed yet"}`}
        className={`h-36 w-full touch-none rounded-sm border-2 border-dashed bg-white ${invalid ? "border-critical" : "border-border-strong"}`}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
      />
      <div className="flex items-center justify-between gap-2 text-caption text-ink-muted">
        <span>{signed ? "Signed. Clear it to sign again." : "Sign inside the box."}</span>
        <Button variant="ghost" size="sm" disabled={!signed} onClick={clear}>
          <Eraser size={16} aria-hidden /> Clear signature
        </Button>
      </div>
    </div>
  );
}
