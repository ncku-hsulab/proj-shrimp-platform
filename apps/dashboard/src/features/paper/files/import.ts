import { scanPage } from "../scan";
import type { PageScan } from "../schema";
import { ImportProblem, mediaType, readBytes, readPhoto } from "./media";

export type ImportPage = { name: string; page: number; of: number } & (
  | { scan: PageScan }
  | { error: string }
);
export type Reading = {
  name: string;
  file: number;
  pages?: { current: number; total: number };
};
export const maxPages = 20;
const overLimit = "每次最多辨識 20 頁，請將剩餘頁面分批匯入";

interface PageSource {
  of: number;
  read(page: number): Promise<ImageData>;
  close?(): Promise<void>;
}

async function openFile(file: File, signal: AbortSignal): Promise<PageSource> {
  const header = await readBytes(file.slice(0, 1024 * 1024), signal);
  signal.throwIfAborted();
  const type = mediaType(header, file.size);
  if (type === "application/pdf") {
    const { openPdf } = await import("./pdf");
    return openPdf(file, signal);
  }
  return { of: 1, read: () => readPhoto(file.slice(0, file.size, type), signal) };
}

async function recognize(source: PageSource, page: number, signal: AbortSignal) {
  let pixels: ImageData;
  try {
    pixels = await source.read(page);
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof ImportProblem) throw error;
    throw new ImportProblem("無法讀取這一頁，請確認影像完整且未超過 2,500 萬像素");
  }
  return scanPage(pixels, signal);
}

/** Sequential, 1-based results. A failed document does not consume the
 * page budget. Aborting rejects with the caller's reason, never a bad page. */
export async function* importPages(
  files: File[],
  signal: AbortSignal,
  onRead?: (item: Reading) => void,
): AsyncGenerator<ImportPage> {
  signal.throwIfAborted();
  let attempted = 0;
  for (const [index, file] of files.entries()) {
    signal.throwIfAborted();
    const name = file.name;
    if (attempted === maxPages) {
      yield { name, page: 1, of: 1, error: overLimit };
      return;
    }
    const current = { name, file: index + 1 };
    onRead?.(current);
    let source: PageSource;
    try {
      source = await openFile(file, signal);
    } catch (error) {
      signal.throwIfAborted();
      yield {
        name,
        page: 1,
        of: 1,
        error: error instanceof ImportProblem ? error.message : "無法開啟檔案，請重新選取",
      };
      continue;
    }
    try {
      for (let page = 1; page <= source.of; page++) {
        signal.throwIfAborted();
        const info = { name, page, of: source.of };
        if (attempted === maxPages) {
          yield { ...info, error: overLimit };
          return;
        }
        onRead?.({ ...current, pages: { current: page, total: source.of } });
        attempted++;
        let result: ImportPage;
        try {
          const scan = await recognize(source, page, signal);
          result = { ...info, scan };
        } catch (error) {
          signal.throwIfAborted();
          result = { ...info, error: error instanceof Error ? error.message : "無法辨識這一頁" };
        }
        signal.throwIfAborted();
        yield result;
      }
    } finally {
      await source.close?.();
    }
  }
}
