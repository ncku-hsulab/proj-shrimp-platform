import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { MonthRow } from "@/api/types";
import { MonthTable } from "./MonthTable";

vi.mock("@/app/context", () => ({ useApp: () => ({ site: "hualien", board: { ponds: [] } }) }));
vi.mock("@/hooks/useJump", () => ({ useJump: () => ({}) }));
vi.mock("@/app/state", () => ({
  useWorkspaceState: (key: string, initial: unknown) => [
    key === "monthExpand/hualien/2028-02" ? { current: true } : initial,
    () => {},
  ],
}));

const row: MonthRow = {
  pond: "12A-2",
  zone: "十二池區",
  status: "active",
  cycle: { id: "current", openedAt: "2027-11-10T08:00:00+08:00" },
  batchIds: ["batch"],
  openingCount: 80,
  closingCount: 80,
  stocked: 0,
  received: 0,
  movedIn: 0,
  movedOut: 0,
  sent: 0,
  lost: 0,
  retired: 0,
  harvested: 0,
  activeDates: [],
  activeDays: 0,
  feedDays: 0,
  stoppedDays: 0,
  missingFeedDays: 0,
  missingOffers: 0,
  otherUnits: false,
  waterCount: 0,
  sensorWaterCount: 0,
  sampleDays: 1,
  latestWeightG: 7.5,
  latestSample: { date: "2028-02-28", batchId: "batch", sex: "female" },
  fcrMissingDays: 1,
  fcrStart: "2028-01-30",
  fcrEnd: "2028-02-26",
  fcrBasis: {
    previous: { lastWeightDate: "2028-01-30", meanWeightG: 5 },
    current: { lastWeightDate: "2028-02-26", meanWeightG: 6.25 },
    completeDays: 26,
    incompleteDays: 1,
    offeredG: 1234,
  },
  fcrReason: "缺少可比對的全池推估尾數",
};
function table(month: string, view: "growth" | "stock" = "growth") {
  return renderToStaticMarkup(
    <MonthTable rows={[row]} month={month} view={view} batches={new Map([["batch", "試驗批"]])} />,
  );
}

describe("月結表核對列", () => {
  it("保留同場同月展開狀態，區別最近一筆樣本與全池月均重", () => {
    const html = table("2028-02");
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('aria-controls="fcr-current"');
    expect(html).toContain('id="fcr-current"');
    expect(html).toContain("2028-02-28");
    expect(html).toContain("試驗批 · 母");
    expect(html).toContain("7.5");
    expect(html).toContain("6.25");
    expect(html).toContain("缺漏 1 天");
    expect(html).toContain("缺少可比對的全池推估尾數");
  });
  it("未展開時顯示原因，其他月份和尾數頁籤不帶入核對列", () => {
    const collapsed = table("2028-03");
    expect(collapsed).toContain('aria-expanded="false"');
    expect(collapsed).toContain("缺少可比對的全池推估尾數");
    expect(collapsed).not.toContain("fcr-values");
    const stock = table("2028-02", "stock");
    expect(stock).not.toContain("fcr-values");
    expect(stock).not.toContain("月均重");
  });
});
