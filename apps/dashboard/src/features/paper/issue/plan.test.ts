import { describe, expect, it, vi } from "vitest";
import type { BroodAnimal, PaperForm, PaperIssue, Pond } from "@/api/types";
import {
  issuePages,
  matches,
  moveRow,
  plan,
  TargetChanged,
  targets,
  toggleSelection,
  type Settings,
} from "./plan";

const settings: Settings = {
  site: "annan",
  date: "2028-03-12",
  kind: "water",
  meal: "3",
  feedCode: " 餌 A ",
};
const when = "2028-03-11T12:00:00+08:00";

function pond(code: string, fields: Partial<Pond> = {}): Pond {
  return {
    code,
    site: "annan",
    cycleId: "period-" + code,
    zone: "育成區",
    status: "active",
    openedAt: when,
    attention: false,
    hasWeight: false,
    holdings: [],
    otherUnits: false,
    todayFeeds: 0,
    todayGrams: 0,
    version: 1,
    tagged: 0,
    ...fields,
  };
}

function animal(tag: string): BroodAnimal {
  return {
    tag,
    pond: "M1",
    id: "animal-" + tag,
    taggedAt: when,
    updatedAt: when,
    batchId: "sample",
    sex: "F",
  };
}

function response(request: PaperIssue): PaperForm {
  return {
    ...request,
    issuedAt: when,
    issuedBy: "測試",
    rows: request.rows.map((row) => ({
      ...row,
      cycleId: "period-" + row.pond,
      animalId: row.tag ? "animal-" + row.tag : undefined,
    })),
  };
}
const rows = targets(
  Array.from({ length: 33 }, (_, i) => pond("NR" + (i + 1))),
  [],
  settings,
);

describe("紙單開立", () => {
  it("依作業日、場別及池況列出可登記池，蓄養中只接受水質", () => {
    const ponds = [
      pond("LR1"),
      pond("LR2", { status: "holding" }),
      pond("LR3", { status: "empty", cycleId: undefined }),
      pond("LR4", { openedAt: "2028-03-13T07:00:00+08:00" }),
      pond("12A-1", { site: "hualien" }),
    ];
    expect(targets(ponds, [], settings).map((row) => row.pond)).toEqual(["LR1", "LR2"]);
    expect(targets(ponds, [], { ...settings, kind: "checklist" }).map((row) => row.pond)).toEqual([
      "LR1",
    ]);
    const east = targets(ponds, [], { ...settings, site: "hualien" });
    expect(east).toHaveLength(1);
    expect(matches(east[0], "hualien", "Ａ１")).toBe(true);
  });

  it("秤重列鎖定個體，以自然眼標順序列出在場個體", () => {
    const roster = [
      animal("F10"),
      animal("F2"),
      { ...animal("F3"), retiredAt: when },
      { ...animal("F4"), taggedAt: "2028-03-14T00:00:00+08:00" },
    ];
    const weigh = { ...settings, kind: "weigh" } as const;
    const picks = targets([pond("M1")], roster, weigh);
    expect(picks.map((r) => r.tag)).toEqual(["F2", "F10"]);
    expect(matches(picks[1], "annan", "f10")).toBe(true);
    expect(plan(weigh, picks).requests[0].rows).toEqual([
      { pond: "M1", tag: "F2" },
      { pond: "M1", tag: "F10" },
    ]);
    const changed = targets([pond("M1")], [{ ...animal("F2"), id: "replacement" }], weigh);
    expect(changed[0].key).not.toBe(picks[0].key);
  });

  it("只切換目前篩選範圍，保留先選次序，重排後依新順序分頁", () => {
    const picks = toggleSelection([rows[16]], rows.slice(0, 18), true);
    expect(picks).toHaveLength(18);
    expect(picks[0]).toBe(rows[16]);
    expect(toggleSelection(picks, rows.slice(0, 16), false)).toEqual([rows[16], rows[17]]);
    const moved = moveRow(picks, 16, -1);
    expect(moved[15]).toBe(picks[16]);
    expect(moveRow(moved, 0, -1)).toBe(moved);
    const pages = plan(settings, moved).requests;
    expect(pages[0].rows.at(-1)?.pond).toBe(picks[16].pond);
    expect(pages[1].rows[0].pond).toBe(picks[15].pond);
    expect(pages[0]).not.toHaveProperty("meal");
    expect(pages[0]).not.toHaveProperty("feedCode");
  });

  it("安南逐餐和花蓮按日各自套用整頁料號", () => {
    const feed = { ...settings, kind: "feed" } as const;
    expect(plan(feed, rows).requests.every((r) => r.meal === 3 && r.feedCode === "餌 A")).toBe(
      true,
    );
    const east = plan({ ...feed, site: "hualien" }, rows).requests;
    expect(east.every((r) => r.meal === undefined && r.feedCode === "餌 A")).toBe(true);
  });

  it("中途斷線後沿用原單號，續開剩餘頁，已完成的頁面不再發出", async () => {
    let batch = plan(settings, rows);
    const [a, b, c] = batch.requests.map((r) => r.id);
    expect(batch.requests.map((r) => r.rows.length)).toEqual([16, 16, 1]);
    expect(new Set([a, b, c]).size).toBe(3);
    const calls: string[] = [];
    const issue = vi.fn(async (request: PaperIssue) => {
      calls.push(request.id);
      if (calls.length === 2) throw new Error("連線中斷");
      return response(request);
    });
    const send = () =>
      issuePages(batch, issue, new AbortController().signal, (next) => {
        batch = next;
      });
    await expect(send()).rejects.toThrow("連線中斷");
    expect(batch.completed.map((r) => r.id)).toEqual([a]);
    expect((await send()).map((r) => r.id)).toEqual([a, b, c]);
    await send();
    expect(calls).toEqual([a, b, b, c]);
  });

  it("帳號切換時丟棄舊回應，不開下一張", async () => {
    const scope = new AbortController();
    const report = vi.fn();
    const issue = vi.fn(async (request: PaperIssue) => {
      scope.abort();
      return response(request);
    });
    await expect(
      issuePages(plan(settings, rows), issue, scope.signal, report),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(issue).toHaveBeenCalledOnce();
    expect(report).not.toHaveBeenCalled();
  });

  it("勾選後換池期就暫停後續開立與列印", async () => {
    const issue = vi.fn(async (request: PaperIssue) => {
      const page = response(request);
      page.rows[0].cycleId = "new";
      return page;
    });
    await expect(
      issuePages(plan(settings, rows), issue, new AbortController().signal, vi.fn()),
    ).rejects.toBeInstanceOf(TargetChanged);
    expect(issue).toHaveBeenCalledOnce();
  });
});
