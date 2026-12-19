import type { TrendPoint, TrendSeries } from "@ui";
import type { FeedDay, Reading } from "@/api/types";
import { dayCount } from "@/lib/time";

export const metrics = {
  weight: { label: "均重", unit: "g／尾" },
  feed: { label: "投料", unit: "g" },
  temperature: { label: "水溫", unit: "°C" },
  oxygen: { label: "溶氧", unit: "mg/L" },
  ph: { label: "pH", unit: "pH" },
  salinity: { label: "鹽度", unit: "ppt" },
  kh: { label: "總鹼度", unit: "mg/L CaCO₃" },
  tan: { label: "總氨氮 TAN", unit: "ppm" },
  nitrite: { label: "亞硝酸 NO₂⁻", unit: "ppm" },
  calcium: { label: "鈣離子", unit: "mg/L" },
  vibrio: { label: "弧菌數", unit: "CFU/mL" },
  tbc: { label: "總生菌數", unit: "CFU/mL" },
};
export type Chart = keyof typeof metrics;
export const frequent = ["weight", "feed", "temperature", "oxygen"] satisfies Chart[];
export const others = (Object.keys(metrics) as Chart[]).filter(
  (k) => !frequent.some((v) => v === k),
);

export function measurementSeries(
  water: Reading[],
  chart: Exclude<Chart, "weight" | "feed">,
): TrendSeries[] {
  const keys = chart === "ph" ? (["ph", "phMin", "phMax"] as const) : [chart];
  return keys
    .map((key) => ({
      name: key === "phMin" ? "pH 下限" : key === "phMax" ? "pH 上限" : metrics[key].label,
      points: water.map((x) => ({ date: x.at, value: x.data[key] ?? null })),
    }))
    .filter((series) => series.points.some((point) => point.value !== null));
}

// One null separator is enough for a gap of any length. A blank day is not a zero.
export function feedingSeries(feeding: FeedDay[]): TrendSeries[] {
  const points: TrendPoint[] = [];
  for (const item of feeding) {
    const previous = points.at(-1);
    if (previous && dayCount(previous.date, item.date) > 1) {
      points.push({
        date: new Date(Date.parse(previous.date) + 86400000).toISOString().slice(0, 10),
        value: null,
      });
    }
    points.push({
      date: item.date,
      value: item.offeredG ?? null,
      note: item.stopped
        ? "停餌"
        : item.missingOffers
          ? "部分實投未填"
          : item.otherUnits
            ? "其他單位另計"
            : undefined,
    });
  }
  return [{ name: "實投重量", points }];
}
