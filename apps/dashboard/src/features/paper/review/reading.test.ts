import { describe, expect, it } from "vitest";
import type { PaperForm, Pond } from "@/api/types";
import type { PageScan, Values } from "../schema";
import { actualDay, newDraft, readTime, review, status, storedTime } from "./reading";

const form: PaperForm = {
  id: "ce7d1359-5db9-466d-9592-44786a846c1c",
  site: "annan",
  kind: "water",
  date: "2024-02-29",
  issuedAt: "2024-02-28T19:00:00+08:00",
  issuedBy: "示範",
  rows: [
    { pond: "M1", cycleId: "C1" },
    { pond: "M2", cycleId: "C2" },
  ],
};
const ponds: Pond[] = form.rows.map(({ pond, cycleId }) => ({
  site: form.site,
  code: pond,
  cycleId,
  version: 8,
  zone: "催熟區",
  status: "active",
  attention: false,
  hasWeight: false,
  holdings: [],
  otherUnits: false,
  todayFeeds: 0,
  todayGrams: 0,
  tagged: 0,
}));
const value = (input: string) => ({ value: input, uncertain: false });
const clock = { hour: value("00"), minute: value("00") };
function scanned(first: Values, kind: PaperForm["kind"] = "water"): PageScan {
  return { id: form.id, kind, time: clock, rows: [first, {}], rowCount: 2, preview: new Blob() };
}
describe("回掃核對", () => {
  it("空白列預設略過，零是讀值，確認前不產生提交命令", () => {
    const draft = newDraft(form, ponds, scanned({ salinity: value("0") }));
    expect(draft.rows.map((r) => r.chosen)).toEqual([true, false]);
    expect(review(form, draft, ponds).body).toBeUndefined();
    draft.confirmed = true;
    expect(review(form, draft, ponds).body).toEqual({
      at: "2024-02-29T00:00:00+08:00",
      confirmed: true,
      rows: [{ index: 0, version: 8, salinity: 0 }],
    });
    expect(review(form, draft, ponds, Date.parse("2024-02-28T15:59:59Z")).timeError).toContain(
      "不可晚於",
    );
    draft.rows[1].chosen = true;
    expect(review(form, draft, ponds).body).toBeUndefined();
    expect(review(form, draft, ponds).issues.has(1)).toBe(true);
  });
  it("阻擋錯單、錯列與錯版，已入帳的列不會重送", () => {
    const scan = scanned({ temperature: value("25.3") });
    for (const mismatch of [
      { kind: "feed" as const },
      { id: "other" },
      { rowCount: 3 },
      { rows: [{}] },
    ]) {
      expect(() => newDraft(form, ponds, { ...scan, ...mismatch })).toThrow("與原單不符");
    }
    const draft = newDraft(form, ponds, scan);
    draft.confirmed = true;
    const later = review(
      form,
      draft,
      ponds.map((p) => ({ ...p, version: 9 })),
    );
    expect(later.changed).toBe(true);
    expect(later.body).toBeUndefined();
    expect(
      review(
        form,
        draft,
        ponds.map((p) => ({ ...p, cycleId: "new" })),
      ).issues.get(0),
    ).toContain("原池期");
    const completed = {
      ...form,
      at: "2024-02-29T03:14:00+08:00",
      rows: [{ ...form.rows[0], entryId: "submitted" }, form.rows[1]],
    };
    expect(status(completed, completed.rows[0])).toBe("已入帳");
    expect(status(completed, completed.rows[1])).toBe("待補登");
    expect(review(completed, draft, ponds).chosen).toBe(0);
    expect(readTime(completed, scan.time)).toEqual(completed.at);
  });
  it("跨日僅供安南逐餐投餵使用，保留原記帳日", () => {
    const overnight = { ...clock, overnight: value("yes") };
    expect(actualDay("2024-02-29", true)).toBe("2024-03-01");
    expect(actualDay("2024-12-31", true)).toBe("2025-01-01");
    expect(readTime(form, overnight)).toBeUndefined();
    const feed = { ...form, kind: "feed" as const, meal: 3 };
    expect(readTime({ ...feed, site: "hualien" }, overnight)).toBeUndefined();
    const at = readTime(feed, overnight);
    expect(at).toBe("2024-03-01T00:00:00+08:00");
    expect(storedTime({ ...feed, at })).toEqual({ hour: "00", minute: "00", overnight: true });
    expect(readTime(feed, { ...clock, hour: value("24") })).toBeUndefined();
    expect(readTime(feed, { ...clock, minute: value("60") })).toBeUndefined();
  });
  it.each<[PaperForm["kind"], Values, string]>([
    ["feed", { stopped: value("yes"), offeredG: value("1") }, "停餌"],
    ["checklist", { count: value("5"), maleCount: value("2"), femaleCount: value("4") }, "公母"],
    ["checklist", { deaths: value("1.5") }, "整數"],
    ["water", { temperature: { value: "27", uncertain: true } }, "標記"],
    ["water", { ph: value("14.1") }, "pH"],
    ["weigh", { weightG: value("0") }, "大於 0"],
  ])("拒絕 %s 不一致的讀值 %j", (kind, values, message) => {
    const sheet = { ...form, kind };
    const draft = newDraft(sheet, ponds, scanned(values, kind));
    draft.confirmed = true;
    const { body, issues } = review(sheet, draft, ponds);
    expect(body).toBeUndefined();
    expect(issues.get(0)).toContain(message);
  });
});
