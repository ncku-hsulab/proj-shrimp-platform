import { markers } from "../schema";
import {
  distance,
  point,
  projection,
  type Point,
  type Projection,
  type Raster,
} from "./projection";

type Plane = { width: number; height: number; values: Uint8Array; step: number };
type Marker = Point & { side: number; cost: number };
type Fit = { matrix: Projection; cost: number };

const markerWidth = 6;
const markerAspect = (markers[3].y - markers[0].y) / (markers[1].x - markers[0].x);

// Work on a compact monochrome copy. Keep the original colour for crops and
// the full-page audit preview. A transparent PDF pixel is unprinted paper.
export function monochrome(source: Raster): Plane {
  const { width: w, height: h, data } = source;
  const step = Math.max(1, Math.ceil(Math.max(w, h) / 1600));
  const width = Math.floor(w / step),
    height = Math.floor(h / step);
  const values = new Uint8Array(width * height);
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i++) {
      let sum = 0;
      for (let j = 0; j < step; j++)
        for (let k = 0; k < step; k++) {
          const index = ((y * step + j) * w + x * step + k) * 4;
          sum += 0.299 * data[index] + 0.587 * data[index + 1] + 0.114 * data[index + 2];
        }
      values[i] = Math.round(sum / (step * step));
    }
  }
  return { width, height, values, step };
}

// Each threshold uses the local paper brightness, so a cast shadow on a
// corner does not suppress that marker or become a fifth marker itself.
function mask({ width: w, height: h, values }: Plane, invert: boolean) {
  const stride = w + 1;
  const integral = new Uint32Array(stride * (h + 1));
  const ink = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    let sum = 0;
    for (let x = 0; x < w; x++) {
      const gray = values[y * w + x];
      sum += invert ? 255 - gray : gray;
      integral[(y + 1) * stride + x + 1] = integral[y * stride + x + 1] + sum;
    }
  }
  const radius = Math.max(10, Math.round(Math.max(w, h) / 30));
  for (let y = 1; y < h - 1; y++) {
    const low = Math.max(0, y - radius),
      high = Math.min(h, y + radius + 1);
    for (let x = 1; x < w - 1; x++) {
      const l = Math.max(0, x - radius),
        r = Math.min(w, x + radius + 1);
      const total =
        integral[high * stride + r] -
        integral[low * stride + r] -
        integral[high * stride + l] +
        integral[low * stride + l];
      const mean = total / ((r - l) * (high - low));
      const index = y * w + x;
      const value = invert ? 255 - values[index] : values[index];
      if (value < mean * 0.78 - 7) ink[index] = 1;
    }
  }
  return ink;
}

function findSquares(plane: Plane, invert: boolean) {
  const { width: w, height: h, step } = plane;
  const ink = mask(plane, invert);
  const next = [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1];
  const queue = new Int32Array(ink.length);
  const expected = (Math.max(w, h) * markerWidth) / 297;
  const found: Marker[] = [];
  for (let start = 0; start < ink.length; start++) {
    if (!ink[start]) continue;
    queue[0] = start;
    ink[start] = 0;
    let n = 1,
      sx = 0,
      sy = 0,
      xx = 0,
      xy = 0,
      yy = 0;
    let left = w,
      right = 0,
      top = h,
      bottom = 0;
    for (let head = 0; head < n; head++) {
      const p = queue[head],
        x = p % w,
        y = Math.floor(p / w);
      sx += x;
      sy += y;
      xx += x * x;
      xy += x * y;
      yy += y * y;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      for (const d of next) {
        if (ink[p + d]) {
          ink[p + d] = 0;
          queue[n++] = p + d;
        }
      }
    }
    const side = Math.sqrt(n);
    if (
      side < Math.max(6, expected * 0.34) ||
      side > expected * 1.85 ||
      left < 2 ||
      top < 2 ||
      right >= w - 2 ||
      bottom >= h - 2
    )
      continue;
    const width = right - left + 1,
      height = bottom - top + 1;
    if (n / (width * height) < 0.37 || width > height * 2 || height > width * 2) continue;
    const x = sx / n,
      y = sy / n;
    // For a solid square (also after rotation and a local affine stretch),
    // sqrt(det(covariance)) equals area/12. Text and open boxes fail this test.
    const variance = (xx / n - x * x) * (yy / n - y * y) - (xy / n - x * y) ** 2;
    const fill = (12 * Math.sqrt(Math.max(0, variance))) / n;
    if (fill < 0.89 || fill > 1.16) continue;
    found.push({
      x: (x + 0.5) * step,
      y: (y + 0.5) * step,
      side: side * step,
      cost: Math.abs(Math.log(side / expected)) + Math.abs(fill - 1),
    });
  }
  return found.sort((a, b) => a.cost - b.cost).slice(0, 20);
}

function markerContrast(plane: Plane, m: Projection, center: Point, invert: boolean) {
  let inner = 0,
    outer = 0;
  // Check the interior and an unprinted margin on all four sides. Every
  // marker must be completely present, independent of the barcode decoder.
  for (const dx of [-1, 0, 1])
    for (const dy of [-1, 0, 1]) {
      if (dx === 0 && dy === 0) continue;
      for (const r of [2.25, 3.85]) {
        const p = point(m, center.x + r * dx, center.y + r * dy);
        const x = Math.floor(p.x / plane.step),
          y = Math.floor(p.y / plane.step);
        if (x < 0 || y < 0 || x >= plane.width || y >= plane.height) return false;
        const value = plane.values[y * plane.width + x];
        if (r < 3) inner += value;
        else outer += value;
      }
    }
  return (invert ? inner - outer : outer - inner) > 8 * 28;
}

function assess(plane: Plane, m: Projection, corners: readonly Marker[], invert: boolean) {
  let cost = 0;
  for (const [i, center] of markers.entries()) {
    const a = corners[i];
    const b = point(m, center.x + 1, center.y);
    const c = point(m, center.x, center.y + 1);
    const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
    if (area < 2.25) return;
    const ratio = a.side / (markerWidth * Math.sqrt(area));
    if (ratio < 0.74 || ratio > 1.3 || !markerContrast(plane, m, center, invert)) return;
    cost += Math.abs(Math.log(ratio));
  }
  return cost;
}

function addFits(plane: Plane, points: Marker[], invert: boolean, fits: Fit[]) {
  const x = points.reduce((v, p) => v + p.x, 0) / 4;
  const y = points.reduce((v, p) => v + p.y, 0) / 4;
  points.sort((a, b) => Math.atan2(a.y - y, a.x - x) - Math.atan2(b.y - y, b.x - x));
  const edges = points.map((p, i) => distance(p, points[(i + 1) % 4]));
  if (Math.min(...edges) < Math.max(plane.width, plane.height) * plane.step * 0.17) return;
  for (let i = 0; i < 4; i++) {
    const a = points[i],
      b = points[(i + 1) % 4],
      c = points[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (cross < edges[i] * edges[(i + 1) % 4] * 0.44 || edges[i] > 2 * edges[(i + 2) % 4]) return;
  }
  for (let i = 0; i < 4; i++) {
    const ratio =
      ((edges[i] + edges[(i + 2) % 4]) * markerAspect) / (edges[(i + 1) % 4] + edges[(i + 3) % 4]);
    if (ratio < 0.61 || ratio > 1.64) continue;
    const corners = [
      points[i],
      points[(i + 1) % 4],
      points[(i + 2) % 4],
      points[(i + 3) % 4],
    ] as const;
    const matrix = projection(corners);
    if (!matrix) continue;
    const cost = assess(plane, matrix, corners, invert);
    if (cost !== undefined) fits.push({ matrix, cost: cost + Math.abs(Math.log(ratio)) });
  }
}

// The asymmetric Data Matrix position will resolve 0 vs. 180 degrees.
export function candidates(plane: Plane, invert = false) {
  const found = findSquares(plane, invert);
  const fits: Fit[] = [];
  for (let i = 0; i < found.length - 3; i++)
    for (let j = i + 1; j < found.length - 2; j++)
      for (let k = j + 1; k < found.length - 1; k++)
        for (let l = k + 1; l < found.length; l++)
          addFits(plane, [found[i], found[j], found[k], found[l]], invert, fits);
  return fits
    .sort((a, b) => a.cost - b.cost)
    .slice(0, 12)
    .map((f) => f.matrix);
}
