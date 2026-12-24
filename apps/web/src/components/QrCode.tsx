/** QR code for the join link, drawn as SVG squares (dark ink on a card-white square). */
import type { ReactNode } from "react";
import { encode } from "uqr";

export function QrCode({
  value,
  label,
  size = 220,
}: {
  value: string;
  label: string;
  size?: number;
}): ReactNode {
  const { data } = encode(value, { ecc: "M", border: 2 });
  const n = data.length;
  // One path for all dark modules: small and fast to render.
  let d = "";
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) if (data[y]?.[x]) d += `M${x} ${y}h1v1h-1z`;
  }
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${n} ${n}`}
      width={size}
      height={size}
      shapeRendering="crispEdges"
      className="rounded-lg bg-card-face"
    >
      <rect width={n} height={n} fill="#fbf8f1" />
      <path d={d} fill="#1d1a17" />
    </svg>
  );
}
