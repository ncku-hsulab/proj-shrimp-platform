import { markers, type Rect } from "../schema";

export type Point = { x: number; y: number };
export type Quad = readonly [Point, Point, Point, Point];
export type Projection = {
  xx: number;
  xy: number;
  x0: number;
  yx: number;
  yy: number;
  y0: number;
  wx: number;
  wy: number;
  w0: number;
};
export type Raster = Pick<ImageData, "width" | "height" | "data">;

export const pageRect = { x: 0, y: 0, width: 210, height: 297 };
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

// Source coordinates are pixel edges; the centre of the first pixel is 0.5.
// Compose millimetres -> unit square -> quadrilateral. Four non-collinear
// fiducials determine the homography, including the perspective denominator.
export function projection([a, b, c, d]: Quad): Projection | undefined {
  const bx = b.x - c.x,
    by = b.y - c.y,
    dx = d.x - c.x,
    dy = d.y - c.y;
  const det = bx * dy - dx * by;
  if (Math.abs(det) < 1e-6) return;
  const tx = a.x - b.x + c.x - d.x,
    ty = a.y - b.y + c.y - d.y;
  const g = (tx * dy - dx * ty) / det,
    h = (bx * ty - tx * by) / det;
  const left = markers[0].x,
    top = markers[0].y;
  const width = markers[1].x - left,
    height = markers[3].y - top;
  const xx = (b.x - a.x + g * b.x) / width,
    xy = (d.x - a.x + h * d.x) / height;
  const yx = (b.y - a.y + g * b.y) / width,
    yy = (d.y - a.y + h * d.y) / height;
  const wx = g / width,
    wy = h / height;
  const p = {
    xx,
    xy,
    x0: a.x - left * xx - top * xy,
    yx,
    yy,
    y0: a.y - left * yx - top * yy,
    wx,
    wy,
    w0: 1 - left * wx - top * wy,
  };
  // Reject a projection with a horizon crossing the physical page.
  for (const x of [0, pageRect.width])
    for (const y of [0, pageRect.height]) {
      if (!(wx * x + wy * y + p.w0 > 0.12)) return;
    }
  return p;
}

export function point(m: Projection, x: number, y: number): Point {
  const inv = 1 / (m.wx * x + m.wy * y + m.w0);
  return { x: (m.xx * x + m.xy * y + m.x0) * inv, y: (m.yx * x + m.yy * y + m.y0) * inv };
}

// A fixed sampling scale keeps the pen-width and blank-cell criteria physical.
// Bilinear resampling avoids breaking thin pen strokes into isolated dots.
export function rectify(source: Raster, m: Projection, rect: Rect, scale: number, invert = false) {
  const { width: w, height: h, data: src } = source;
  const result = new ImageData(Math.round(rect.width * scale), Math.round(rect.height * scale));
  const out = result.data;
  for (let row = 0, i = 0; row < result.height; row++) {
    const y = rect.y + (row + 0.5) / scale;
    const x0 = m.xy * y + m.x0,
      y0 = m.yy * y + m.y0,
      w0 = m.wy * y + m.w0;
    for (let col = 0; col < result.width; col++, i += 4) {
      const x = rect.x + (col + 0.5) / scale;
      const inv = 1 / (m.wx * x + w0);
      const u = (m.xx * x + x0) * inv - 0.5,
        v = (m.yx * x + y0) * inv - 0.5;
      out[i + 3] = 255;
      if (u < 0 || v < 0 || u > w - 1 || v > h - 1) {
        out[i] = out[i + 1] = out[i + 2] = 255;
        continue;
      }
      const a = Math.min(w - 2, Math.floor(u)),
        b = Math.min(h - 2, Math.floor(v));
      const f = u - a,
        g = v - b;
      const j = (b * w + a) * 4,
        k = j + w * 4;
      for (let c = 0; c < 3; c++) {
        const t = src[j + c] * (1 - f) + src[j + c + 4] * f;
        const l = src[k + c] * (1 - f) + src[k + c + 4] * f;
        const value = t * (1 - g) + l * g;
        out[i + c] = invert ? 255 - value : value;
      }
    }
  }
  return result;
}
