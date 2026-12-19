import { afterEach, describe, expect, it, vi } from "vitest";
import { scanPage } from "./index";
import type { Reply } from "./worker";

const page = {
  width: 320,
  height: 460,
  colorSpace: "srgb",
  data: new Uint8ClampedArray(320 * 460 * 4),
} satisfies ImageData;

function workerStub() {
  const post = vi.fn();
  const stop = vi.fn();
  let respond: ((reply: Reply) => void) | undefined;
  class TestWorker {
    onmessage?: (message: { data: Reply }) => void;
    constructor() {
      respond = (reply) => this.onmessage?.({ data: reply });
    }
    postMessage = post;
    terminate = stop;
  }
  vi.stubGlobal("Worker", TestWorker);
  return { post, stop, reply: (data: Reply) => respond?.(data) };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("掃描 Worker", () => {
  it("過大或已取消的任務不複製影像", async () => {
    const { post } = workerStub();
    await expect(scanPage({ ...page, width: 3100 })).rejects.toThrow("尺寸");
    const cancel = new AbortController();
    cancel.abort();
    await expect(scanPage(page, cancel.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(post).not.toHaveBeenCalled();
  });
  it("取消處理立即終止背景工作，原圖保留", async () => {
    const { post, stop } = workerStub();
    const cancel = new AbortController();
    const pending = scanPage(page, cancel.signal);
    expect(post).toHaveBeenCalledWith(page);
    cancel.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(stop).toHaveBeenCalledOnce();
  });
  it("無法辨識的紙單不回傳部分資料，解除取消訂閱", async () => {
    const { reply, stop } = workerStub();
    const cancel = new AbortController();
    const pending = scanPage(page, cancel.signal);
    reply({ problem: "無法辨識紙單右上角的條碼" });
    await expect(pending).rejects.toThrow("無法辨識紙單右上角的條碼");
    cancel.abort();
    expect(stop).toHaveBeenCalledOnce();
  });
  it("完成後回傳原紙單資訊與預覽，不保留背景執行緒", async () => {
    const { reply, stop } = workerStub();
    const pending = scanPage(page);
    const result = {
      id: "sample",
      kind: "water" as const,
      rowCount: 1,
      time: {},
      rows: [{}],
      preview: new Blob(),
    };
    reply({ result });
    await expect(pending).resolves.toBe(result);
    expect(stop).toHaveBeenCalledOnce();
  });
});
