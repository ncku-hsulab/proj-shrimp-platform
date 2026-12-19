import { describe, expect, it } from "vitest";
import { markers } from "../schema";
import { alignedGrid } from "./alignment";
import { candidates, monochrome } from "./locate";
import { distance, projection, point, type Point, type Raster } from "./projection";

function raster(width: number, height: number): Raster {
  return { width, height, data: new Uint8ClampedArray(width * height * 4).fill(255) };
}

it("四角決定透視矩陣，中心與邊緣採用同一組毫米座標", () => {
  const expected = ({ x, y }: Point) => ({
    x: (x * 4 + 0.21 * y + 30) / (1 + 0.0011 * y - 0.0003 * x),
    y: (y * 4 - 0.09 * x + 60) / (1 + 0.0011 * y - 0.0003 * x),
  });
  const [a, b, c, d] = markers.map(expected);
  const p = projection([a, b, c, d])!;
  for (const q of [...markers, { x: 49, y: 40 }, { x: 105, y: 149 }, { x: 206, y: 292 }])
    expect(distance(expected(q), point(p, q.x, q.y))).toBeLessThan(0.00001);
  expect(projection([a, a, a, a])).toBeUndefined();
});

function fixture(angle: number, inverted: boolean, missing?: number) {
  const image = raster(920, 900);
  const cos = Math.cos(angle),
    sin = Math.sin(angle);
  function project({ x, y }: Point) {
    return {
      x: 460 + ((x - 105) * cos - (y - 148.5) * sin) * 2.3,
      y: 450 + ((x - 105) * sin + (y - 148.5) * cos) * 2.3,
    };
  }
  const centers = markers.map(project);
  for (let y = 0; y < image.height; y++)
    for (let x = 0; x < image.width; x++) {
      const light = Math.round(70 + (175 * x) / image.width);
      const j = (y * image.width + x) * 4;
      image.data[j] = image.data[j + 1] = image.data[j + 2] = inverted ? 255 - light : light;
    }
  for (const [n, m] of centers.entries()) {
    if (n === missing) continue;
    for (let y = Math.floor(m.y) - 11; y <= m.y + 11; y++)
      for (let x = Math.floor(m.x) - 11; x <= m.x + 11; x++) {
        const u = x + 0.5 - m.x,
          v = y + 0.5 - m.y;
        if (Math.abs(u * cos + v * sin) > 6.9 || Math.abs(v * cos - u * sin) > 6.9) continue;
        const i = (y * image.width + x) * 4;
        image.data[i] = image.data[i + 1] = image.data[i + 2] = inverted ? 246 : 9;
      }
  }
  return { plane: monochrome(image), centers };
}

describe("定位方塊", () => {
  it.each([
    [0, false],
    [90, false],
    [180, false],
    [270, false],
    [37, true],
  ] as const)("陰影下仍能定位旋轉 %i 度的文件，反色 %s", (degrees, inverted) => {
    const { plane, centers } = fixture((degrees * Math.PI) / 180, inverted);
    const fits = candidates(plane, inverted);
    // Two orientations remain until the asymmetric barcode is read.
    expect(fits).toHaveLength(2);
    const result = fits.some((m) =>
      markers.every((corner, i) => distance(point(m, corner.x, corner.y), centers[i]) < 0.8),
    );
    expect(result).toBe(true);
  });
  it.each([0, 1, 2, 3])("少了第 %i 處方塊不可依紙張長寬猜測位置", (missing) => {
    expect(candidates(fixture(0.18, false, missing).plane)).toEqual([]);
  });
  it("紙上其他方塊誤充角落時，以已印的格線交叉核對", () => {
    const page = raster(800, 510);
    const rows = [18, 29.4, 40.8].map((y) => ({ bounds: { x: 12, y, width: 80, height: 11.4 } }));
    for (const y of [18, 29.4, 40.8, 52.2]) {
      const row = Math.round(y * 8);
      page.data.fill(120, (row * page.width + 96) * 4, (row * page.width + 790) * 4);
    }
    expect(alignedGrid(page, 8, rows)).toBe(false);
    for (let y = 18 * 8; y < 52.2 * 8; y++) {
      const i = (y * page.width + 36 * 8) * 4;
      page.data[i + 1] = 170;
    }
    expect(alignedGrid(page, 8, rows)).toBe(true);
    const shifted = rows.map(({ bounds }) => ({ bounds: { ...bounds, y: bounds.y + 3 } }));
    expect(alignedGrid(page, 8, shifted)).toBe(false);
    expect(alignedGrid(page, 8, [])).toBe(false);
  });
});
