import type { Field, Guess, MarkField, Rect, Values } from "../schema";
import type { Raster } from "./projection";
import { normalizeDigit, type Ink } from "./digit";

type Classifier = (pixels: Float32Array) => { digit: number; confidence: number };
type Cell = Ink | "blank" | "uncertain";
const blank = (): Guess => ({ value: "", uncertain: false });
const unsure = (): Guess => ({ value: "", uncertain: true });

function shade(page: Raster, x: number, y: number) {
  const i = (y * page.width + x) * 4;
  const r = page.data[i],
    g = page.data[i + 1],
    b = page.data[i + 2];
  // Include the darkest channel to retain coloured pen strokes.
  return Math.round((Math.min(r, g, b) * 2 + r + g + b) / 5);
}

function quantile(counts: Uint32Array, n: number) {
  for (let i = 0; i < counts.length; i++) {
    n -= counts[i];
    if (n <= 0) return i;
  }
  return 255;
}

function extract(page: Raster, scale: number, box: Rect): Cell {
  // Exclude the printed outline. The preprinted decimal is outside both boxes.
  const startX = Math.round((box.x + 0.45) * scale),
    startY = Math.round((box.y + 0.45) * scale);
  const width = Math.round((box.x + box.width - 0.45) * scale) - startX;
  const height = Math.round((box.y + box.height - 0.45) * scale) - startY;
  if (
    startX < 0 ||
    startY < 0 ||
    startX + width > page.width ||
    startY + height > page.height ||
    width < 6 ||
    height < 6
  )
    return "uncertain";
  const total = width * height;
  const gray = new Uint8Array(total);
  const histogram = new Uint32Array(256);
  for (let y = 0, i = 0; y < height; y++)
    for (let x = 0; x < width; x++, i++) {
      const value = shade(page, x + startX, y + startY);
      gray[i] = value;
      histogram[value]++;
    }
  // Use unprinted paper above and below as a second reference. A completely
  // filled yes/no box otherwise has no background pixels of its own.
  const margin = new Uint32Array(256);
  let samples = 0;
  for (const y of [box.y - 0.7, box.y + box.height + 0.7]) {
    const line = Math.round(y * scale);
    if (line < 0 || line >= page.height) continue;
    for (let x = 0; x < width; x++) {
      margin[shade(page, startX + x, line)]++;
      samples++;
    }
  }
  const white = Math.max(
    quantile(histogram, 0.83 * total),
    samples ? quantile(margin, 0.6 * samples) : 0,
  );
  if (white < 48) return "uncertain";
  const depth = white - quantile(histogram, 0.007 * total);
  const noise = Math.max(11, white * 0.07);
  const contrast = Math.max(28, depth - noise);
  const data = new Float32Array(total);
  let x0 = width,
    y0 = height,
    x1 = 0,
    y1 = 0,
    count = 0;
  for (let i = 0; i < total; i++) {
    const value = Math.min(1, (white - gray[i] - noise) / contrast);
    if (value < 0.18) continue;
    const x = i % width,
      y = Math.floor(i / width);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
    data[i] = value;
    count++;
  }
  if (count < Math.max(4, total * 0.0018)) return "blank";
  if (count < total * 0.012 || depth < Math.max(25, white * 0.14)) return "uncertain";
  return { data, width, height, x0, x1, y0, y1, count };
}

// Ignore tiny specks, but do not merge multiple significant, separated
// components into a single prediction (e.g. two digits written in one box).
function clean(ink: Ink) {
  const { data, width: w, height: h } = ink;
  const seen = new Uint8Array(data.length);
  const queue = new Int32Array(data.length);
  let major = 0;
  ink.x0 = w;
  ink.x1 = 0;
  ink.y0 = h;
  ink.y1 = 0;
  for (let i = 0; i < data.length; i++) {
    if (!data[i] || seen[i]) continue;
    let n = 1,
      left = w,
      right = 0,
      top = h,
      bottom = 0;
    queue[0] = i;
    seen[i] = 1;
    for (let j = 0; j < n; j++) {
      const p = queue[j],
        x = p % w,
        y = Math.floor(p / w);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const next = p + dy * w + dx;
          if (x + dx >= 0 && x + dx < w && !seen[next] && data[next]) {
            seen[next] = 1;
            queue[n++] = next;
          }
        }
    }
    if (n < Math.max(4, ink.count * 0.035)) {
      for (let j = 0; j < n; j++) data[queue[j]] = 0;
      continue;
    }
    if (n > ink.count * 0.19) major++;
    ink.x0 = Math.min(ink.x0, left);
    ink.x1 = Math.max(ink.x1, right);
    ink.y0 = Math.min(ink.y0, top);
    ink.y1 = Math.max(ink.y1, bottom);
  }
  const height = ink.y1 - ink.y0 + 1,
    width = ink.x1 - ink.x0 + 1;
  return (
    major === 1 &&
    height >= 0.24 * h &&
    width >= 2 &&
    width <= height * 1.35 &&
    height < h * 0.99 &&
    width < w * 0.99 &&
    ink.count < w * h * 0.59
  );
}

export function digitGuess(ink: Cell, predict: Classifier): Guess {
  if (ink === "blank") return blank();
  if (ink === "uncertain" || !clean(ink)) return unsure();
  const { digit, confidence } = predict(normalizeDigit(ink));
  if (
    !Number.isInteger(digit) ||
    digit < 0 ||
    digit > 9 ||
    !(confidence >= 0.95 && confidence <= 1)
  )
    return unsure();
  return { value: String(digit), uncertain: false };
}

export function assembleNumber(cells: Guess[], decimals: number): Guess {
  if (cells.some((c) => c.uncertain)) return unsure();
  if (cells.every((c) => !c.value)) return blank();
  const split = cells.length - decimals;
  const whole = cells
    .slice(0, split)
    .map((c) => c.value || " ")
    .join("")
    .trimStart();
  const fraction = cells
    .slice(split)
    .map((c) => c.value || " ")
    .join("")
    .trimEnd();
  // A blank between digits, or the absence of any integer before the printed
  // decimal point, is ambiguous. Never invent missing zeros.
  if (!whole || whole.includes(" ") || fraction.includes(" ")) return unsure();
  return { value: whole + (fraction ? "." + fraction : ""), uncertain: false };
}

function markGuess(page: Raster, scale: number, field: MarkField): Guess {
  let value = "";
  for (const choice of field.choices) {
    const ink = extract(page, scale, choice.cell);
    if (ink === "blank") continue;
    if (ink === "uncertain" || value) return unsure();
    const coverage = ink.count / (ink.width * ink.height);
    const span = Math.max((ink.x1 - ink.x0 + 1) / ink.width, (ink.y1 - ink.y0 + 1) / ink.height);
    // A skewed box outline can enter the edge of a crop. It must never act
    // like a positive answer (especially a confirmed feed stoppage).
    let centreInk = 0;
    for (let y = Math.floor(ink.height * 0.25); y < ink.height * 0.75; y++)
      for (let x = Math.floor(ink.width * 0.25); x < ink.width * 0.75; x++)
        centreInk += ink.data[y * ink.width + x];
    if (coverage < 0.025 || span < 0.24 || centreInk < ink.width * ink.height * 0.008)
      return unsure();
    value = choice.value;
  }
  return { value, uncertain: false };
}

export function readFields(
  page: Raster,
  scale: number,
  fields: Field[],
  predict: Classifier,
): Values {
  const values: Values = {};
  for (const field of fields) {
    values[field.key] =
      field.type === "mark"
        ? markGuess(page, scale, field)
        : assembleNumber(
            field.cells.map((box) => digitGuess(extract(page, scale, box), predict)),
            field.decimals,
          );
  }
  return values;
}
