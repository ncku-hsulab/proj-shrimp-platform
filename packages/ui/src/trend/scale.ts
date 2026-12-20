import { nearest, type TrendData } from "./data";
import { timeAxis } from "./labels";

function verticalScale(min: number, max: number, height: number, decimals: number) {
  const top = 13,
    bottom = height - 27;
  const intervals = Math.max(2, Math.min(6, Math.round((bottom - top) / 40)));
  if (min === max) {
    const pad = Math.max(Math.abs(max) * 0.1, 10 ** -decimals);
    min = min === 0 ? 0 : min - pad;
    max += pad;
  }
  const rough = (max - min) / intervals;
  const magnitude = Math.floor(Math.log10(rough));
  const factor = [1, 2, 2.5, 5, 10].find((n) => n * 10 ** magnitude >= rough) ?? 10;
  const step = factor * 10 ** magnitude;
  const low = Math.floor(min / step + 1e-9);
  const high = Math.ceil(max / step - 1e-9);
  const precision = Math.max(0, -magnitude + (factor === 2.5 ? 1 : 0));
  const format = new Intl.NumberFormat("zh-TW", { maximumFractionDigits: Math.min(precision, 12) });
  const y = (value: number) => bottom - ((value / step - low) * (bottom - top)) / (high - low);
  const ticks = Array.from({ length: high - low + 1 }, (_, i) => {
    const value = (low + i) * step;
    return { label: format.format(value), y: y(value) };
  });
  return { ticks, top, bottom, y };
}

export function scale(
  data: TrendData,
  width: number,
  height: number,
  decimals: number,
  compact: boolean,
) {
  const { frames, min, max } = data;
  const { ticks, top, bottom, y } = verticalScale(min, max, height, decimals);
  const { first, last, span, formatX } = timeAxis(frames);
  const halfLabel = Math.ceil(formatX(first).length * 3.25);
  const scaleWidth = Math.max(...ticks.map((tick) => tick.label.length * 7 + 11));
  const left = compact ? 6 : Math.max(halfLabel + 3, scaleWidth);
  const right = Math.max(left + 1, width - (compact ? scaleWidth : halfLabel + 4));
  const x = (t: number) =>
    span ? left + ((right - left) * (t - first)) / span : (left + right) / 2;

  // A pointer moves through elapsed time. Keep the inverse transform next to x
  // so both follow the same plot margins when a container changes width.
  const frameAt = (position: number) =>
    nearest(frames, first + (span * (position - left)) / (right - left));
  const spacing = 2 * halfLabel + (compact ? 34 : 22);
  const columns = Math.min(compact ? 2 : 6, Math.max(1, Math.floor((right - left) / spacing)));
  const dates = [first];
  for (let i = 1; i < columns; i++) {
    const t = frames[nearest(frames, first + (span * i) / columns)].time;
    const previous = dates[dates.length - 1];
    if (x(t) - x(previous) < spacing || right - x(t) < spacing) continue;
    if (formatX(t) !== formatX(previous) && formatX(t) !== formatX(last)) dates.push(t);
  }
  if (span && right - left >= 2 * halfLabel + 4) dates.push(last);
  return {
    compact,
    width,
    ticks,
    top,
    bottom,
    left,
    right,
    x,
    y,
    frameAt,
    span,
    dates: dates.map((t) => ({ x: x(t), label: formatX(t) })),
  };
}

export type Scale = ReturnType<typeof scale>;
