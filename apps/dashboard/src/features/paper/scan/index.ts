import type { PageScan } from "../schema";
import type { Reply } from "./worker";

export function scanPage(image: ImageData, signal?: AbortSignal): Promise<PageScan> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    if (
      Math.min(image.width, image.height) < 64 ||
      Math.max(image.width, image.height) > 2600 ||
      image.data.length !== 4 * image.width * image.height
    )
      throw new Error("紙單影像尺寸不符，請重新選擇照片或 PDF");
    const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    function finish() {
      signal?.removeEventListener("abort", cancel);
      worker.terminate();
    }
    function cancel() {
      finish();
      reject(signal?.reason ?? new DOMException("已取消辨識", "AbortError"));
    }
    function failed() {
      finish();
      reject(new Error("無法啟動紙單辨識，請檢查瀏覽器並重新載入"));
    }
    worker.onerror = failed;
    worker.onmessageerror = failed;
    worker.onmessage = ({ data }: MessageEvent<Reply>) => {
      finish();
      if ("problem" in data) reject(new Error(data.problem));
      else resolve(data.result);
    };
    signal?.addEventListener("abort", cancel, { once: true });
    try {
      // Structured clone, not a transfer: the caller may reuse this photo.
      worker.postMessage(image);
    } catch {
      failed();
    }
  });
}
