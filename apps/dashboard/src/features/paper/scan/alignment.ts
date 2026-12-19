import { grid } from "../form/layout";
import type { Rect } from "../schema";
import type { Raster } from "./projection";

// A filled mark or a dark square in the background can look like a missing
// corner. Verify the ruling independently, before trusting any field location.
export function alignedGrid(page: Raster, scale: number, rows: readonly { bounds: Rect }[]) {
  if (!rows.length) return false;
  const { width, data } = page;
  const offsets = Math.round(0.5 * scale);
  const outside = Math.round(0.9 * scale);
  const sample = (x: number, y: number) => data[(y * width + x) * 4 + 1];
  function line(bounds: Rect, y: number) {
    const center = Math.round(y * scale);
    let hits = 0;
    for (let i = 0; i < 40; i++) {
      const x = Math.floor((bounds.x + (bounds.width * (i + 0.5)) / 40) * scale);
      const paper = Math.min(sample(x, center - outside), sample(x, center + outside));
      let ink = paper;
      for (let j = -offsets; j <= offsets; j++) ink = Math.min(ink, sample(x, center + j));
      if (paper - ink > Math.max(7, paper * 0.075)) hits++;
    }
    return hits >= 28;
  }
  // A sideways shear leaves all horizontal rulings intact. Verify the lighter
  // vertical separator between the pond labels and the first writable field.
  function column(bounds: Rect) {
    const center = Math.round(grid.firstColumn * scale);
    let hits = 0;
    for (let i = 0; i < 8; i++) {
      const y = Math.floor((bounds.y + bounds.height * (0.15 + (0.7 * (i + 0.5)) / 8)) * scale);
      const paper = Math.min(sample(center - outside, y), sample(center + outside, y));
      let ink = paper;
      for (let j = -offsets; j <= offsets; j++) ink = Math.min(ink, sample(center + j, y));
      if (paper - ink > Math.max(4, paper * 0.036)) hits++;
    }
    return hits >= 5;
  }
  const first = rows[0].bounds;
  const last = rows[rows.length - 1].bounds;
  if (!line(first, first.y) || !line(last, last.y + last.height)) return false;
  const interior = rows.slice(1);
  const visible = interior.filter(({ bounds }) => line(bounds, bounds.y));
  const upright = rows.filter(({ bounds }) => column(bounds));
  return visible.length >= interior.length * 0.7 && upright.length >= rows.length * 0.7;
}
