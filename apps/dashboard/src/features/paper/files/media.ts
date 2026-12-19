// Bound the compressed file and decoded raster independently. A small PNG
// can otherwise allocate hundreds of megabytes before drawing to canvas.
export const maxPixels = 25_000_000;
export const scanEdge = 2600;
const MiB = 1024 * 1024;

export class ImportProblem extends Error {}

export function readBytes(blob: Blob, signal: AbortSignal): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const reader = new FileReader();
    const abort = () => reader.abort();
    reader.onloadend = () => {
      signal.removeEventListener("abort", abort);
      if (signal.aborted) reject(signal.reason);
      else if (reader.result instanceof ArrayBuffer) resolve(new Uint8Array(reader.result));
      else reject(new ImportProblem("無法讀取檔案，請重新選取"));
    };
    reader.readAsArrayBuffer(blob);
    signal.addEventListener("abort", abort, { once: true });
  });
}

export function checkDimensions(width: number, height: number) {
  if (!Number.isFinite(width * height) || Math.min(width, height) < 64)
    throw new ImportProblem("影像過小或尺寸異常，請重新拍攝");
  if (Math.max(width, height) > 8192 || width * height > maxPixels)
    throw new ImportProblem("照片超過 2,500 萬像素或長邊超過 8,192 px，請縮小後再匯入");
}

export function rasterSize(width: number, height: number, upscale = false) {
  const scale = Math.min(upscale ? Infinity : 1, scanEdge / Math.max(width, height));
  const w = Math.round(width * scale),
    h = Math.round(height * scale);
  if (!Number.isFinite(w * h) || Math.min(w, h) < 64 || !Number.isFinite(scale) || scale <= 0)
    throw new ImportProblem("紙單的尺寸或比例異常，請確認頁面完整");
  return { width: w, height: h, scale };
}

function checkJPEG(view: DataView) {
  // Skip APP, COM and table segments by their declared length. Embedded
  // thumbnails in EXIF must never supply the main image's dimensions.
  let p = 2;
  while (p < view.byteLength && view.getUint8(p) === 0xff) {
    while (p < view.byteLength && view.getUint8(p) === 0xff) p++;
    if (p + 3 > view.byteLength) break;
    const marker = view.getUint8(p++);
    if (marker === 0xd9 || marker === 0xda) break;
    const length = view.getUint16(p);
    if (length < 2 || p + length > view.byteLength) break;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (length < 8) break;
      return checkDimensions(view.getUint16(p + 5), view.getUint16(p + 3));
    }
    p += length;
  }
  throw new ImportProblem("找不到 JPEG 尺寸，請將照片另存後再試");
}

// Camera files shared by phone may arrive with an empty or generic MIME.
export function mediaType(header: Uint8Array, size: number) {
  if (size === 0) throw new ImportProblem("檔案是空的，請重新選取");
  const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
  // Some scanners prepend a byte order mark or a line break to %PDF-.
  let start = header[0] === 0xef && header[1] === 0xbb && header[2] === 0xbf ? 3 : 0;
  while (start < 1024 && [9, 10, 13, 32].includes(header[start])) start++;
  if (
    header.length >= start + 5 &&
    view.getUint32(start) === 0x25504446 &&
    header[start + 4] === 0x2d
  ) {
    if (size > 50 * MiB) throw new ImportProblem("PDF 超過 50 MiB，請分成較小的檔案");
    return "application/pdf";
  }
  if (size > 24 * MiB) throw new ImportProblem("照片超過 24 MiB，請縮小後再匯入");
  if (
    header.length >= 24 &&
    view.getUint32(0) === 0x89504e47 &&
    view.getUint32(4) === 0x0d0a1a0a &&
    view.getUint32(8) === 13 &&
    view.getUint32(12) === 0x49484452
  ) {
    checkDimensions(view.getUint32(16), view.getUint32(20));
    return "image/png";
  }
  if (header.length >= 3 && view.getUint16(0) === 0xffd8 && header[2] === 0xff) {
    checkJPEG(view);
    return "image/jpeg";
  }
  throw new ImportProblem("請選擇 JPEG、PNG 照片或 PDF，其他格式請先轉檔");
}

export async function rasterize(
  width: number,
  height: number,
  signal: AbortSignal,
  draw: (context: CanvasRenderingContext2D) => void | Promise<void>,
) {
  signal.throwIfAborted();
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  try {
    const context = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
    if (!context) throw new ImportProblem("裝置無法載入影像，請關閉其他頁面再試");
    context.fillStyle = "white";
    context.fillRect(0, 0, width, height);
    await draw(context);
    signal.throwIfAborted();
    return context.getImageData(0, 0, width, height);
  } finally {
    canvas.width = canvas.height = 0;
  }
}

export async function readPhoto(photo: Blob, signal: AbortSignal): Promise<ImageData> {
  signal.throwIfAborted();
  // Use WebKit's native EXIF orientation before computing target dimensions.
  // Applying the EXIF transform manually would double-rotate phone photos.
  const image = new Image();
  const url = URL.createObjectURL(photo);
  const release = () => image.removeAttribute("src");
  try {
    signal.addEventListener("abort", release, { once: true });
    image.decoding = "async";
    image.style.imageOrientation = "from-image";
    image.src = url;
    await image.decode();
    signal.throwIfAborted();
    checkDimensions(image.naturalWidth, image.naturalHeight);
    const { width, height } = rasterSize(image.naturalWidth, image.naturalHeight);
    return await rasterize(width, height, signal, (context) => {
      context.imageSmoothingQuality = "high";
      context.drawImage(image, 0, 0, width, height);
    });
  } catch (error) {
    // Removing src while decode() is pending can report an EncodingError.
    signal.throwIfAborted();
    if (error instanceof ImportProblem) throw error;
    throw new ImportProblem("無法解碼照片，請另存為 JPEG 或 PNG 後重試");
  } finally {
    signal.removeEventListener("abort", release);
    release();
    URL.revokeObjectURL(url);
  }
}
