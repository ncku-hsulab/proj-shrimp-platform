// The recognizer was trained on white strokes over a black 28 × 28 field.
// Here "ink" is opacity, not luminance: 1 is a fully inked source pixel.
export interface Ink {
  data: Float32Array;
  width: number;
  height: number;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  count: number;
}

function sample({ width: w, height: h, data }: Ink, x: number, y: number) {
  if (x < 0 || y < 0 || x >= w - 1 || y >= h - 1) return 0;
  const u = Math.floor(x),
    v = Math.floor(y);
  const a = x - u,
    b = y - v,
    p = v * w + u;
  return (
    (data[p] * (1 - a) + data[p + 1] * a) * (1 - b) +
    (data[p + w] * (1 - a) + data[p + w + 1] * a) * b
  );
}

function adjustPenWidth(pixels: Float32Array) {
  // Twice the ink area divided by its perimeter estimates stroke thickness.
  // Use a fractional dilation/erosion so thin ballpoint strokes remain legible
  // without turning a narrow 0 into a filled shape.
  let mass = 0,
    variation = 0;
  for (let y = 1; y < 28; y++)
    for (let x = 1; x < 28; x++) {
      const i = y * 28 + x;
      mass += pixels[i];
      variation += Math.abs(pixels[i] - pixels[i - 1]) + Math.abs(pixels[i] - pixels[i - 28]);
    }
  const width = (2 * mass) / Math.max(variation, 0.001);
  const change = Math.max(-0.52, Math.min(0.9, (2.3 - width) * 0.5));
  const result = pixels.slice();
  const extremum = change > 0 ? Math.max : Math.min;
  for (let y = 1; y < 27; y++)
    for (let x = 1; x < 27; x++) {
      const i = y * 28 + x;
      const level = extremum(
        pixels[i],
        pixels[i - 1],
        pixels[i + 1],
        pixels[i - 28],
        pixels[i + 28],
      );
      result[i] += Math.abs(change) * (level - pixels[i]);
    }
  return result;
}

export function normalizeDigit(ink: Ink) {
  let mass = 0,
    sx = 0,
    sy = 0;
  for (let y = 0, i = 0; y < ink.height; y++)
    for (let x = 0; x < ink.width; x++, i++) {
      const weight = ink.data[i];
      mass += weight;
      sx += x * weight;
      sy += y * weight;
    }
  const pixels = new Float32Array(28 * 28);
  if (mass === 0) return pixels;
  const cx = sx / mass,
    cy = sy / mass;
  const step = Math.max(ink.x1 - ink.x0 + 1, ink.y1 - ink.y0 + 1) / 20;
  // Integrate subpixels instead of taking the nearest source sample. Rotated
  // strokes retain partial coverage and the centre of mass lands at 13.5.
  for (let y = 0, i = 0; y < 28; y++)
    for (let x = 0; x < 28; x++, i++) {
      let sum = 0;
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++)
          sum += sample(ink, cx + (x - 13.5 + a / 3) * step, cy + (y - 13.5 + b / 3) * step);
      pixels[i] = sum / 9;
    }
  return adjustPenWidth(pixels);
}
