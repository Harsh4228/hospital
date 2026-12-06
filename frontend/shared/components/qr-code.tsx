import { qrSvgPath } from "@/shared/lib/qr";

// A QR code for printed labels (wristbands, passes, sample tubes). Always black on white: it is
// read by scanners, whatever the screen theme.
export function QrCode({ value, size, label }: { value: string; size: string; label: string }) {
  const { path, size: modules } = qrSvgPath(value);
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${modules} ${modules}`} style={{ width: size, height: size }} shapeRendering="crispEdges">
      <rect width={modules} height={modules} fill="white" />
      <path d={path} fill="black" />
    </svg>
  );
}
