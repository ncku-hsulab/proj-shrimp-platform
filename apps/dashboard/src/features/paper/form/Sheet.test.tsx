import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PaperForm } from "@/api/types";
import { barcodeRect, markers, type Field, type Kind, type Rect } from "../schema";
import { Sheet } from "./Sheet";
import { layout } from "./layout";

const kinds: Kind[] = ["water", "feed", "weigh", "checklist"];
const columns: Record<Kind, string[]> = {
  water: ["temperature", "ph", "oxygen", "salinity"],
  feed: ["offeredG", "stopped"],
  weigh: ["weightG"],
  checklist: ["count", "femaleCount", "maleCount", "molts", "deaths", "residualM", "residualK"],
};
const barcode = "data:image/png;base64,AQUA";
function form(kind: Kind, rowCount = 3): PaperForm {
  return {
    id: "55252180-ae82-43ed-9380-993b069aa545",
    site: "annan",
    date: "2026-11-30",
    kind,
    issuedAt: "2026-11-30T08:00:00+08:00",
    issuedBy: "private-user",
    ...(kind === "feed" ? { meal: 2, feedCode: "F-22" } : {}),
    rows: Array.from({ length: rowCount }, (_, i) => ({
      pond: "MT1-" + (i + 1),
      cycleId: "private-cycle",
      tag: kind === "weigh" ? "T-" + (100 + i) : undefined,
    })),
  };
}
function render(data: PaperForm, demo = false) {
  return renderToStaticMarkup(<Sheet form={data} barcode={barcode} demo={demo} />);
}
function boxes(field: Field) {
  return field.type === "number" ? field.cells : field.choices.map((c) => c.cell);
}
function coordinates({ x, y, width, height }: Rect) {
  return [x, y, width, height];
}

describe.each(kinds)("%s paper", (kind) => {
  it("keeps 16 fixed rows, generous inset boxes and distinct decimal spaces", () => {
    const { time, rows } = layout(kind);
    expect(rows).toHaveLength(16);
    expect(time.map((f) => f.key)).toEqual(
      kind === "feed" ? ["hour", "minute", "overnight"] : ["hour", "minute"],
    );
    expect(time.slice(0, 2).map((f) => boxes(f).length)).toEqual([2, 2]);
    let bottom = Math.max(...time.flatMap(boxes).map((c) => c.y + c.height));
    for (const { bounds, fields } of rows) {
      expect(fields.map((f) => f.key)).toEqual(columns[kind]);
      expect(bounds.y).toBeGreaterThanOrEqual(bottom - 1e-6);
      bottom = bounds.y + bounds.height;
      let nextX = bounds.x;
      for (const field of fields) {
        const cells = boxes(field);
        for (const c of cells) {
          expect(c.x).toBeGreaterThan(nextX + 0.4);
          expect(c.x + c.width).toBeLessThan(bounds.x + bounds.width - 0.4);
          expect(c.y).toBeGreaterThan(bounds.y + 0.4);
          expect(c.y + c.height).toBeLessThan(bottom - 0.4);
          expect(Math.min(c.width, c.height)).toBeGreaterThanOrEqual(7);
          nextX = c.x + c.width;
        }
        if (field.type === "number") {
          expect(field.decimals).toBe(kind === "checklist" ? 0 : 2);
          if (field.decimals) {
            const i = cells.length - field.decimals;
            expect(cells[i].x - cells[i - 1].x - cells[i - 1].width).toBeGreaterThan(2.5);
          }
        }
      }
    }
    expect(bottom).toBeLessThan(248);
  });

  it("prints only issued rows, with the scanner's exact A4 coordinates", () => {
    const data = form(kind);
    const svg = render(data);
    expect(svg).toContain('class="paper-sheet"');
    expect(svg).toContain('viewBox="0 0 210 297"');
    expect(svg).toContain('width="210mm" height="297mm"');
    expect(svg).toContain(data.id);
    expect(svg).not.toContain("private-");
    expect(svg).not.toContain("示範資料");
    expect(svg).toContain("填寫人簽名");
    expect(svg).toContain("現場備註");
    expect(svg).toContain(`href="${barcode}"`);
    expect(svg.match(/data-row=/g)).toHaveLength(data.rows.length);
    const readRect = (tag: string) =>
      ["x", "y", "width", "height"].map((k) =>
        Number(new RegExp(` ${k}="([^"]+)"`).exec(tag)?.[1]),
      );
    expect(readRect(svg.match(/<image [^>]*>/)?.[0] ?? "")).toEqual(coordinates(barcodeRect));
    const rects = svg.match(/<rect [^>]*>/g) ?? [];
    expect(rects.filter((t) => t.includes('fill="black"')).map(readRect)).toEqual(
      markers.map((m) => [m.x - 3, m.y - 3, 6, 6]),
    );
    const template = layout(kind);
    const printed = [
      ...template.time,
      ...template.rows.slice(0, data.rows.length).flatMap((r) => r.fields),
    ];
    const cells = rects.filter((t) => t.includes('stroke-width="0.18"'));
    expect(cells.map(readRect)).toEqual(printed.flatMap(boxes).map(coordinates));
    expect(svg.match(/<circle /g)).toHaveLength(
      2 + printed.filter((f) => f.type === "number" && f.decimals).length,
    );
  });
});

it("leaves residuals explicitly unknown until each yes/no pair is marked", () => {
  const fields = layout("checklist").rows[0].fields;
  const pairs = fields.filter((f) => f.type === "mark");
  expect(pairs.map((f) => f.choices.map((c) => [c.label, c.value]))).toEqual([
    [
      ["有", "yes"],
      ["無", "no"],
    ],
    [
      ["有", "yes"],
      ["無", "no"],
    ],
  ]);
  const data = form("checklist", 16);
  data.rows[0].entryId = "private-event";
  data.rows[0].reading = { index: 0, version: 2, residualK: "yes", note: "private-note" };
  const svg = render(data, true);
  expect(svg).toContain("舊單 V、X 意義未確認");
  expect(svg).toContain("已登記");
  expect(svg).toContain("示範資料");
  expect(svg).not.toContain("private-");
  expect(svg.match(/data-row=/g)).toHaveLength(16);
  expect(
    svg.match(/fill="none" stroke-width="0.18"|stroke-width="0.18" fill="none"/g),
  ).toHaveLength(308);
});

it("prints selected eye tags, including characters that need escaping", () => {
  const data = form("weigh", 1);
  data.rows[0].tag = "T-100<&>";
  expect(render(data)).toContain("T-100&lt;&amp;&gt;");
});

it("distinguishes a next-day meal reprint from a daily total", () => {
  const { time, rows } = layout("feed");
  const marks = [...time, ...rows[0].fields].filter((f) => f.type === "mark");
  expect(marks.map((f) => [f.key, ...f.choices.map((c) => c.value)])).toEqual([
    ["overnight", "yes"],
    ["stopped", "yes"],
  ]);
  const data = form("feed");
  const reprint = render({ ...data, at: "2026-11-30T16:30:00Z" });
  expect(reprint).toContain("沿用 12/01 00:30");
  expect(reprint).toContain("F-22");
  expect(reprint).toContain("第 2 餐");
  expect(reprint).toContain("翌日投餵");
  const daily = render({ ...data, site: "hualien", meal: undefined });
  expect(daily).toContain("每日總量");
  expect(daily).toContain("翌日格留白");
});
