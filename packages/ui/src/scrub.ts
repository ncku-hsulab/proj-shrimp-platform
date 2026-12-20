// Nudge the existing value instead of snapping it to a multiple of step.
// For example 0.128 kg + 0.1 kg must keep the final 28 g.
export function stepAmount(raw: string, step: number, min: number, ticks: number, max = Infinity) {
  if (!ticks || (!raw && ticks < 0)) return raw;
  const value = Number(raw || 0);
  if (!Number.isFinite(value) || !Number.isFinite(step) || step <= 0) return raw;
  const places = Math.max(0, decimals(value), decimals(step));
  const result = Number((value + ticks * step).toFixed(Math.min(100, places)));
  const next = Math.max(min, Math.min(max, result));
  if (!Number.isFinite(next) || (raw && next === value)) return raw;
  return String(next);
}

function decimals(n: number) {
  const [mantissa, exponent] = String(n).split("e");
  return (mantissa.split(".")[1]?.length ?? 0) - Number(exponent ?? 0);
}

// A short movement is precise. Longer strokes reach everyday quantities in
// one pass, even with a narrow phone. Retracing the stroke always undoes it.
export function scrubTicks(distance: number, coarse: boolean) {
  const count = Math.round(Math.abs(distance) / 6);
  const long = coarse && count > 10;
  return Math.sign(distance) * (long ? 10 + (count - 10) * 10 : count);
}

export function nudgeStep(step: number, integer: boolean, shift: boolean, alt: boolean) {
  if (integer) step = Math.max(1, Math.round(step));
  if (shift) return Number((step * 10).toPrecision(15));
  if (alt && !integer) return Number((step / 10).toPrecision(15));
  return step;
}
