const day = 86_400_000;
const taipei = 8 * 3_600_000;
// Farm calendar days, so a sample sent last night has waited one day.
export function daysWaiting(from: string, now: string) {
  const start = Math.floor((Date.parse(from) + taipei) / day);
  const end = Math.floor((Date.parse(now) + taipei) / day);
  return Number.isFinite(end - start) ? Math.max(0, end - start) : 0;
}
