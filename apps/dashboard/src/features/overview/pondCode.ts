import type { Pond } from "@/api/types";
import { norm } from "@/lib/farm";

// Only return a pond from the signed-in board. Never navigate to a QR URL.
export function readPondLink(text: string, origin: string, ponds: Pond[]) {
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return;
  }
  if (url.origin !== origin || url.username || url.password || url.search || url.hash) return;
  const match = /^\/p\/(annan|hualien)\/([a-z0-9-]+)\/?$/i.exec(url.pathname);
  if (!match) return;
  return ponds.find((p) => p.site === match[1] && p.code === norm(match[2], p.site));
}

export async function decodePondCode(frame: Blob | ImageData) {
  const { readBarcodes } = await import("../paper/matrix");
  const codes = await readBarcodes(frame, {
    formats: ["QRCode"],
    maxNumberOfSymbols: 2,
    tryHarder: true,
  });
  if (codes.length > 1) return "";
  if (codes[0]?.isValid) return codes[0].text;
}
