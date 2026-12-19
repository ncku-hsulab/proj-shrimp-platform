import type { Field, FieldKey, Kind, Layout, MarkField, NumericField, Rect } from "../schema";

// All dimensions below are millimetres. The scan regions and the actual
// printed rectangles come from the same coordinates, including short pages.
export const grid = {
  left: 12,
  right: 198,
  firstColumn: 36,
  head: 53,
  firstRow: 64,
  rowHeight: 11.4,
  rowCount: 16,
  timeCenter: 46.5,
} as const;

export const divisions = {
  water: [36, 76.5, 117, 157.5, 198],
  feed: [36, 112, 136, 198],
  weigh: [36, 104, 158, 198],
  checklist: [36, 60.8, 85.6, 110.4, 135.2, 160, 179, 198],
} satisfies Record<Kind, number[]>;

function numeric(
  key: FieldKey,
  label: string,
  unit: string | undefined,
  center: number,
  y: number,
  whole: number,
  decimals: number,
  width: number,
): NumericField {
  const gap = 0.65;
  const dot = decimals > 0 ? 2 : 0;
  const n = whole + decimals;
  const start = center - (n * width + (n - 1) * gap + dot) / 2;
  const cells = Array.from({ length: n }, (_, i): Rect => ({
    x: start + i * (width + gap) + (i >= whole ? dot : 0),
    y: y - 4.1,
    width,
    height: 8.2,
  }));
  return { type: "number", key, label, unit, decimals, cells };
}

function mark(
  key: "overnight" | "stopped" | "residualM" | "residualK",
  label: string,
  x: number,
  y: number,
): MarkField {
  const box = (cx: number): Rect => ({ x: cx - 3.5, y: y - 3.5, width: 7, height: 7 });
  const pair = key === "residualM" || key === "residualK";
  return {
    type: "mark",
    key,
    label,
    choices: pair
      ? [
          { value: "yes", label: "有", cell: box(x - 4.3) },
          { value: "no", label: "無", cell: box(x + 4.3) },
        ]
      : [{ value: "yes", label, cell: box(x) }],
  };
}

function fields(kind: Kind, y: number): Field[] {
  const bounds = divisions[kind];
  const center = (i: number) => (bounds[i] + bounds[i + 1]) / 2;
  switch (kind) {
    case "water":
      return [
        numeric("temperature", "水溫", "°C", center(0), y, 2, 2, 7.6),
        numeric("ph", "pH", undefined, center(1), y, 2, 2, 7.6),
        numeric("oxygen", "溶氧", "mg/L", center(2), y, 2, 2, 7.6),
        numeric("salinity", "鹽度", "ppt", center(3), y, 2, 2, 7.6),
      ];
    case "feed":
      return [
        numeric("offeredG", "實投量", "g", center(0), y, 5, 2, 8.2),
        mark("stopped", "停餌", center(1), y),
      ];
    case "weigh":
      return [numeric("weightG", "個體體重", "g", center(1), y, 3, 2, 8.2)];
    case "checklist":
      return [
        numeric("count", "總隻數", undefined, center(0), y, 3, 0, 7),
        numeric("femaleCount", "母蝦", undefined, center(1), y, 3, 0, 7),
        numeric("maleCount", "公蝦", undefined, center(2), y, 3, 0, 7),
        numeric("molts", "脫殼數", undefined, center(3), y, 3, 0, 7),
        numeric("deaths", "死亡數", undefined, center(4), y, 3, 0, 7),
        mark("residualM", "殘餌 M", center(5), y),
        mark("residualK", "殘餌 K", center(6), y),
      ];
  }
}

export function layout(kind: Kind): Layout {
  const time: Field[] = [
    numeric("hour", "時", undefined, 51, grid.timeCenter, 2, 0, 7.4),
    numeric("minute", "分", undefined, 70, grid.timeCenter, 2, 0, 7.4),
  ];
  if (kind === "feed") time.push(mark("overnight", "翌日", 106, grid.timeCenter));
  const rows = Array.from({ length: grid.rowCount }, (_, i) => {
    const y = grid.firstRow + grid.rowHeight * i;
    const bounds = { x: grid.left, y, width: grid.right - grid.left, height: grid.rowHeight };
    return { bounds, fields: fields(kind, y + grid.rowHeight / 2) };
  });
  return { time, rows };
}
