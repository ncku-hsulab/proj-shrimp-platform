import { readBarcodes } from "../matrix";
import { barcodeRect, parsePayload, type PageScan } from "../schema";
import { layout } from "../form/layout";
import { loadModel } from "../digits/model";
import { alignedGrid } from "./alignment";
import { readFields } from "./cells";
import { candidates, monochrome } from "./locate";
import { pageRect, rectify, type Projection } from "./projection";

const scale = 8; // pixels/mm on the rectified page, independent of the camera.
const quiet = 2;
const region = {
  x: barcodeRect.x - quiet,
  y: barcodeRect.y - quiet,
  width: barcodeRect.width + 2 * quiet,
  height: barcodeRect.height + 2 * quiet,
};

async function identify(image: ImageData, matrix: Projection, inverted: boolean) {
  // The printed symbol has no quiet zone. Rectify its surrounding margin too.
  const crop = rectify(image, matrix, region, 10, inverted);
  const results = await readBarcodes(crop, {
    formats: ["DataMatrix"],
    tryHarder: true,
    tryRotate: true,
    tryInvert: false,
    maxNumberOfSymbols: 2,
    tryDownscale: false,
  });
  if (!results.length) return;
  const [code] = results;
  const data = code.isValid && !code.isMirrored && parsePayload(code.text);
  if (results.length !== 1 || !data)
    throw new Error("不是可用的場務紙單辨識碼，請選用一張原始表單");
  // Do not accept a stray small symbol or a partial page that happened to
  // produce four square blobs. The decoded code must fill its printed slot.
  const corners = Object.values(code.position);
  const actualX = corners.map((p) => p.x),
    actualY = corners.map((p) => p.y);
  const error = Math.max(
    Math.abs(Math.min(...actualX) - quiet * 10),
    Math.abs(Math.max(...actualX) - (crop.width - quiet * 10)),
    Math.abs(Math.min(...actualY) - quiet * 10),
    Math.abs(Math.max(...actualY) - (crop.height - quiet * 10)),
  );
  if (error > 24) return;
  return data;
}

async function locatePage(image: ImageData) {
  // Only the worker's private copy is flattened; caller-owned pixels stay intact.
  const rgba = image.data;
  for (let i = 0; i < rgba.length; i += 4) {
    const alpha = rgba[i + 3];
    if (alpha === 255) continue;
    for (let c = 0; c < 3; c++) rgba[i + c] = 255 - alpha + (rgba[i + c] * alpha) / 255;
    rgba[i + 3] = 255;
  }
  const plane = monochrome(image);
  let sawCorners = false;
  let misaligned = false;
  for (const inverted of [false, true]) {
    const fits = candidates(plane, inverted);
    if (fits.length) sawCorners = true;
    let found;
    for (const matrix of fits) {
      const data = await identify(image, matrix, inverted);
      if (!data) continue;
      const form = layout(data.kind);
      if (data.rowCount > form.rows.length) throw new Error("辨識碼與紙單列數不符");
      const page = rectify(image, matrix, pageRect, scale, inverted);
      const rows = form.rows.slice(0, data.rowCount);
      if (!alignedGrid(page, scale, rows)) {
        misaligned = true;
        continue;
      }
      if (found) throw new Error("照片包含多組定位結果，請每次只拍一張紙單");
      found = { page, timeFields: form.time, rows, data };
    }
    if (found) return found;
  }
  if (misaligned) throw new Error("表格與定位方塊未對齊，請將整張紙攤平再拍一次");
  throw new Error(
    sawCorners
      ? "無法辨識紙單右上角的條碼，請檢查清晰度與反光"
      : "找不到完整的四角定位方塊，請攤平紙張並保留四周空白再拍攝",
  );
}

async function preview(page: ImageData) {
  const canvas = new OffscreenCanvas(page.width, page.height);
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("無法建立校正預覽，請使用支援畫布的瀏覽器");
  ctx.putImageData(page, 0, 0);
  return canvas.convertToBlob({ type: "image/jpeg", quality: 0.92 });
}

export async function scan(image: ImageData): Promise<PageScan> {
  const { page, timeFields, rows: regions, data } = await locatePage(image);
  const [predict, blob] = await Promise.all([loadModel(), preview(page)]);
  const time = readFields(page, scale, timeFields, predict);
  const rows = regions.map((row) => readFields(page, scale, row.fields, predict));
  return { ...data, time, rows, preview: blob };
}
