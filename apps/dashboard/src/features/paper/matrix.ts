import { prepareZXingModule, writeBarcode } from "zxing-wasm/full";
import wasm from "zxing-wasm/full/zxing_full.wasm?url";
import { payload } from "./schema";
import type { PaperForm } from "@/api/types";

// Use the same origin for reading (in a worker) and for printing. Never use a
// public CDN on a workstation that handles images of field records.
prepareZXingModule({ overrides: { locateFile: () => wasm } });
export { readBarcodes } from "zxing-wasm/full";

export async function matrix(form: PaperForm) {
  const result = await writeBarcode(payload(form), {
    format: "DataMatrix",
    options: "forceSquare",
    scale: 1,
    addQuietZones: false,
  });
  if (result.error || !result.svg) throw new Error("無法建立紙單辨識碼，請重新開啟原單");
  // Preserve vector modules and omit the generator's external DOCTYPE.
  const n = result.symbol.width;
  const svg = result.svg
    .slice(result.svg.indexOf("<svg "))
    .replace("<svg ", `<svg shape-rendering="crispEdges" viewBox="0 0 ${n} ${n}" `);
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}
