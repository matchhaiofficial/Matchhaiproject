import { create } from "qrcode/lib/core/qrcode.js";

/**
 * Render the same matchhai://matchrooms/<id> QR route as the lobby in a
 * print-safe SVG. Four modules of white quiet zone are included on every side.
 */
export function buildMatchroomReceiptQrDataUri(payload: string) {
  if (!payload) return null;
  const { modules } = create(payload, { errorCorrectionLevel: "H" });
  const size = modules.size;
  const quiet = 4;
  const dimension = size + quiet * 2;
  const path: string[] = [];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size;) {
      if (!modules.data[y * size + x]) {
        x += 1;
        continue;
      }
      const start = x;
      while (x < size && modules.data[y * size + x]) x += 1;
      path.push(`M${start + quiet} ${y + quiet}h${x - start}v1h-${x - start}z`);
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 ${dimension} ${dimension}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${path.join("")}" fill="#000"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
