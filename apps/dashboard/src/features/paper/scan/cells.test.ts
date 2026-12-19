import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { createClassifier } from "../digits/network";
import type { MarkField, NumericField, Rect } from "../schema";
import { assembleNumber, readFields } from "./cells";
import type { Raster } from "./projection";

const scale = 8;
const yes = { x: 3, y: 2, width: 8, height: 8 };
const no = { ...yes, x: 14 };
const number: NumericField = {
  key: "count",
  label: "尾數",
  type: "number",
  decimals: 0,
  cells: [yes],
};
const mark: MarkField = {
  key: "residualM",
  label: "殘餌",
  type: "mark",
  choices: [
    { value: "yes", label: "有", cell: yes },
    { value: "no", label: "無", cell: no },
  ],
};
const empty = { value: "", uncertain: false };
const uncertain = { value: "", uncertain: true };
function paper(): Raster {
  const width = 200,
    height = 100;
  return { width, height, data: new Uint8ClampedArray(width * height * 4).fill(255) };
}

function draw(
  page: Raster,
  box: Rect,
  paint = (x: number, y: number) => Math.abs(x) < 4 && Math.abs(y) < 4,
) {
  const cx = (box.x + box.width / 2) * scale,
    cy = (box.y + box.height / 2) * scale;
  for (let y = 0; y < page.height; y++)
    for (let x = 0; x < page.width; x++) {
      if (!paint((x - cx) / scale, (y - cy) / scale)) continue;
      const i = (y * page.width + x) * 4;
      page.data[i] = 21;
      page.data[i + 1] = 56;
      page.data[i + 2] = 176;
    }
}

function oval(x: number, y: number) {
  const r = (x / 1.55) ** 2 + (y / 2.65) ** 2;
  return r < 1 && r > 0.53;
}

describe("數字格", () => {
  it.each([
    ["    ", 2, "", false],
    [" 000", 2, "0.00", false],
    [" 87 ", 2, "8.7", false],
    ["18  ", 2, "18", false],
    [" 08", 0, "08", false],
    ["  1", 0, "1", false],
    ["2 01", 2, "", true],
    ["20 1", 2, "", true],
    ["  32", 2, "", true],
    ["1 2", 0, "", true],
    [" 1?2", 2, "", true],
    [" 1  ", 2, "1", false],
  ] as const)("整數右靠、小數左靠，不自動補零 %s", (cells, decimals, value, uncertain) => {
    const items = cells.split("").map((v) => ({
      value: v === "?" ? "" : v.trim(),
      uncertain: v === "?",
    }));
    expect(assembleNumber(items, decimals)).toEqual({ value, uncertain });
  });

  it("空白、細灰框、格外小數點均不交由模型猜測", () => {
    const image = paper();
    draw(
      image,
      yes,
      (x, y) => (Math.abs(x) === 4 && Math.abs(y) <= 4) || (Math.abs(y) === 4 && Math.abs(x) <= 4),
    );
    draw(image, no, (x, y) => x * x + y * y < 0.24);
    const predict = vi.fn(() => ({ digit: 0, confidence: 1 }));
    expect(readFields(image, scale, [number], predict).count).toEqual(empty);
    expect(predict).not.toHaveBeenCalled();
  });

  it("藍筆 0 縮放並質心置中，使用真實模型保留零值", () => {
    const image = paper();
    draw(image, yes, (x, y) => oval(x - 0.8, y + 0.5));
    const weights = readFileSync(new URL("../digits/mnist-v1.bin", import.meta.url));
    const model = createClassifier(
      new Float32Array(weights.buffer, weights.byteOffset, weights.byteLength / 4),
    );
    const classify = vi.fn((input: Float32Array) => {
      expect(input).toHaveLength(28 * 28);
      let sum = 0,
        x = 0,
        y = 0;
      input.forEach((w, i) => {
        sum += w;
        x += w * (i % 28);
        y += w * Math.floor(i / 28);
      });
      expect(Math.abs(x / sum - 13.5)).toBeLessThan(0.4);
      expect(Math.abs(y / sum - 13.5)).toBeLessThan(0.4);
      expect(input.some((x) => x > 0 && x < 1)).toBe(true);
      return model(input);
    });
    expect(readFields(image, scale, [number], classify).count).toEqual({
      value: "0",
      uncertain: false,
    });
    expect(classify).toHaveBeenCalledOnce();
  });
  it("一格兩碼、筆跡未完、過低或無效置信度不帶入數字", () => {
    const image = paper();
    draw(image, yes, oval);
    for (const confidence of [0, 0.949, NaN, Infinity]) {
      expect(readFields(image, scale, [number], () => ({ digit: 7, confidence })).count).toEqual(
        uncertain,
      );
    }
    const predict = vi.fn(() => ({ digit: 7, confidence: 0.99 }));
    for (const paint of [
      (x: number, y: number) => Math.abs(Math.abs(x) - 1) < 0.24 && Math.abs(y) < 2,
      (x: number, y: number) => Math.abs(x) < 0.7 && Math.abs(y) < 0.2,
    ]) {
      const ambiguous = paper();
      draw(ambiguous, yes, paint);
      expect(readFields(ambiguous, scale, [number], predict).count).toEqual(uncertain);
    }
    expect(predict).not.toHaveBeenCalled();
  });
});

it("劃記區別空白、有、無、雙選與淡痕，單格也不把空白當成否", () => {
  const predict = vi.fn(() => ({ digit: 0, confidence: 1 }));
  const form = (image: Raster) => readFields(image, scale, [mark], predict).residualM;
  const image = paper();
  expect(form(image)).toEqual(empty);
  expect(
    readFields(image, scale, [{ ...mark, choices: mark.choices.slice(0, 1) }], predict).residualM,
  ).toEqual(empty);
  draw(image, yes);
  expect(form(image)).toEqual({ value: "yes", uncertain: false });
  draw(image, no);
  expect(form(image)).toEqual(uncertain);
  const other = paper();
  draw(other, no);
  expect(form(other)).toEqual({ value: "no", uncertain: false });
  const dot = paper();
  draw(dot, no, (x, y) => x * x + y * y < 0.17);
  expect(form(dot)).toEqual(uncertain);
  const edge = paper();
  draw(edge, yes, (x, y) => x < -2.9 && Math.abs(y) < 3.6);
  expect(form(edge)).toEqual(uncertain);
  expect(predict).not.toHaveBeenCalled();
});
