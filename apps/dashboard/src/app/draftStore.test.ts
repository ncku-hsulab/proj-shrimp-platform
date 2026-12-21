import { expect, it } from "vitest";
import { clearDrafts, DraftStore, isPersistent } from "./draftStore";

class Device implements Storage {
  private data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  key = (i: number) => [...this.data.keys()][i] ?? null;
  getItem = (k: string) => this.data.get(k) ?? null;
  setItem = (k: string, v: string) => void this.data.set(k, v);
  removeItem = (k: string) => void this.data.delete(k);
  clear = () => this.data.clear();
}
const day = 24 * 60 * 60_000;

it("同帳號可取回草稿，其他帳號看不到，一天後失效", () => {
  const device = new Device();
  let now = 1000;
  const a = new DraftStore("甲", device, () => now);
  a.save("editorDrafts", {}, { LR1: { note: "x", report: new Blob(["pdf"]) } });
  expect(new DraftStore("甲", device, () => now).load("editorDrafts")).toEqual({
    LR1: { note: "x" },
  });
  expect(new DraftStore("乙", device, () => now).load("editorDrafts")).toBeUndefined();
  now += day;
  expect(a.load("editorDrafts")).toBeUndefined();
});

it("兩個分頁各寫各的池，刪除只影響該筆", () => {
  const device = new Device();
  const one = new DraftStore("甲", device);
  const two = new DraftStore("甲", device);
  const draft = { v: 1 };
  one.save("editorDrafts", {}, { LR1: draft });
  two.save("editorDrafts", {}, { LR2: draft });
  one.save("editorDrafts", { LR1: draft }, {});
  expect(two.load("editorDrafts")).toEqual({ LR2: draft });
});

it("登出清除全部草稿，保留其他偏好，儲存空間不可用時不中斷", () => {
  const device = new Device();
  device.setItem("shrimp.skipIntro", "1");
  new DraftStore("甲", device).save("editorDrafts", {}, { LR1: { v: 1 } });
  clearDrafts(device);
  expect(device.length).toBe(1);
  device.setItem = () => {
    throw new Error("quota");
  };
  expect(() => new DraftStore("甲", device).save("editorDrafts", {}, { A: {} })).not.toThrow();
  expect(isPersistent("site")).toBe(false);
});
