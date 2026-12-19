import { getDocument, GlobalWorkerOptions, type PDFPageProxy } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { ImportProblem, maxPixels, rasterize, rasterSize, readBytes } from "./media";

// The browser loads this entire module only for the first PDF in a batch.
GlobalWorkerOptions.workerSrc = workerUrl;

async function renderPage(page: PDFPageProxy, signal: AbortSignal) {
  try {
    // Intrinsic PDF rotation applies to both the page bounds and rendering.
    const base = page.getViewport({ scale: 1 });
    const { width, height, scale } = rasterSize(base.width, base.height, true);
    const viewport = page.getViewport({ scale });
    return await rasterize(width, height, signal, async ({ canvas }) => {
      const render = page.render({ canvas, viewport });
      const cancel = () => render.cancel();
      signal.addEventListener("abort", cancel, { once: true });
      try {
        await render.promise;
      } finally {
        signal.removeEventListener("abort", cancel);
      }
    });
  } finally {
    page.cleanup();
  }
}

export async function openPdf(file: File, signal: AbortSignal) {
  const data = await readBytes(file, signal);
  signal.throwIfAborted();
  const task = getDocument({
    data,
    useWorkerFetch: false,
    useWasm: false,
    stopAtErrors: true,
    maxImageSize: maxPixels,
    canvasMaxAreaInBytes: 32 * 1024 * 1024,
  });
  // Destroy even when the generator is paused at yield. Calling return()
  // afterward or during a failed load must not destroy the worker twice.
  let closing: Promise<void> | undefined;
  const close = () => {
    signal.removeEventListener("abort", abort);
    return (closing ??= task.destroy().catch(() => {
      /* May already be terminated on cancellation. */
    }));
  };
  const abort = () => {
    void close();
  };
  signal.addEventListener("abort", abort, { once: true });
  try {
    const doc = await task.promise;
    signal.throwIfAborted();
    if (doc.numPages < 1) throw new ImportProblem("PDF 裡沒有頁面");
    return {
      of: doc.numPages,
      close,
      async read(page: number) {
        return renderPage(await doc.getPage(page), signal);
      },
    };
  } catch (error) {
    await close();
    signal.throwIfAborted();
    if (error instanceof Error && error.name === "PasswordException")
      throw new ImportProblem("PDF 受密碼保護，請選擇未加密的檔案");
    if (error instanceof ImportProblem) throw error;
    throw new ImportProblem("無法開啟 PDF，請確認檔案完整");
  }
}
