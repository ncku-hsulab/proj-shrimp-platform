import { beforeEach, expect, it, vi } from "vitest";
import { scanPage } from "../scan";
import { readPhoto } from "./media";
import { openPdf } from "./pdf";
import { importPages, type ImportPage } from "./import";

vi.mock("../scan", () => ({ scanPage: vi.fn() }));
vi.mock("./pdf", () => ({ openPdf: vi.fn() }));
vi.mock("./media", async (original) => ({
  ...(await original<typeof import("./media")>()),
  readBytes: async (blob: Blob) => new Uint8Array(await blob.arrayBuffer()),
  readPhoto: vi.fn(),
}));

const pdf = new File(["%PDF-1.7"], "多頁.pdf");
const photo = new File(
  [new Uint8Array([255, 216, 255, 192, 0, 11, 8, 3, 32, 2, 88, 1, 1, 17, 0])],
  "無副檔名",
);
const bad = new File(["plain text"], "誤選.jpg", { type: "image/jpeg" });
const pixels = {} as ImageData;
const read = vi.fn(async (_page: number) => pixels);
const close = vi.fn(async () => {});

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(openPdf).mockResolvedValue({ of: 3, read, close });
  vi.mocked(readPhoto).mockResolvedValue(pixels);
  vi.mocked(scanPage).mockResolvedValue({
    id: "example",
    kind: "water",
    rowCount: 1,
    rows: [{}],
    time: {},
    preview: new Blob(),
  });
});

async function collect(files: File[]) {
  const results: ImportPage[] = [];
  for await (const result of importPages(files, new AbortController().signal)) results.push(result);
  return results;
}

it("逐頁隔離選錯檔、解碼與辨識錯誤，保留同一 PDF 的後頁及下一張照片", async () => {
  read.mockRejectedValueOnce(new Error("decode"));
  vi.mocked(scanPage).mockRejectedValueOnce(new Error("缺少四角"));
  const results = await collect([bad, pdf, photo]);
  expect(results).toMatchObject([
    { name: bad.name, page: 1, of: 1, error: expect.stringMatching(/JPEG/) },
    { name: pdf.name, page: 1, of: 3, error: expect.stringMatching(/無法讀取/) },
    { name: pdf.name, page: 2, of: 3, error: "缺少四角" },
    { name: pdf.name, page: 3, of: 3, scan: { kind: "water" } },
    { name: photo.name, page: 1, of: 1, scan: { kind: "water" } },
  ]);
  expect(close).toHaveBeenCalledOnce();
});

it("多檔共用 20 頁額度，超額不解碼，錯誤檔頭不占頁數", async () => {
  vi.mocked(openPdf).mockResolvedValue({ of: 25, read, close });
  const results = await collect([bad, photo, pdf, photo]);
  expect(results.filter((v) => "scan" in v)).toHaveLength(20);
  expect(results.at(-1)).toMatchObject({
    name: pdf.name,
    page: 20,
    of: 25,
    error: expect.stringMatching(/20 頁/),
  });
  expect(read).toHaveBeenCalledTimes(19);
  expect(readPhoto).toHaveBeenCalledOnce();
  expect(close).toHaveBeenCalledOnce();
});

it("照片用完額度時不開啟下一份 PDF", async () => {
  const results = await collect([...Array.from({ length: 20 }, () => photo), pdf]);
  expect(results.at(-1)).toMatchObject({ name: pdf.name, error: expect.stringMatching(/20 頁/) });
  expect(openPdf).not.toHaveBeenCalled();
});

it("取消和提早離開會釋放整份 PDF，不回報誤判或載入下一頁", async () => {
  const controller = new AbortController();
  const stream = importPages([pdf, photo], controller.signal);
  await stream.next();
  expect(read).toHaveBeenCalledTimes(1);
  controller.abort();
  await expect(stream.next()).rejects.toMatchObject({ name: "AbortError" });
  expect(close).toHaveBeenCalledOnce();
  expect(readPhoto).not.toHaveBeenCalled();
  const early = importPages([pdf], new AbortController().signal);
  await early.next();
  await early.return(undefined);
  expect(close).toHaveBeenCalledTimes(2);
  expect(read).toHaveBeenCalledTimes(2);
});

it("辨識進行中取消，丟棄剛完成的頁面", async () => {
  const controller = new AbortController();
  read.mockImplementationOnce(async () => {
    controller.abort();
    return pixels;
  });
  const stream = importPages([pdf, photo], controller.signal);
  await expect(stream.next()).rejects.toMatchObject({ name: "AbortError" });
  expect(close).toHaveBeenCalledOnce();
  expect(readPhoto).not.toHaveBeenCalled();
});

it("進度依實際開檔和辨識頁次前進，錯檔不虛報已讀頁數", async () => {
  const onRead = vi.fn();
  const stream = importPages([bad, pdf, photo], new AbortController().signal, onRead);
  const results: ImportPage[] = [];
  for await (const item of stream) results.push(item);
  expect(results).toHaveLength(5);
  expect(onRead.mock.calls.map(([step]) => step)).toEqual([
    { file: 1, name: bad.name },
    { file: 2, name: pdf.name },
    ...[1, 2, 3].map((current) => ({ file: 2, name: pdf.name, pages: { current, total: 3 } })),
    { file: 3, name: photo.name },
    { file: 3, name: photo.name, pages: { current: 1, total: 1 } },
  ]);
});
