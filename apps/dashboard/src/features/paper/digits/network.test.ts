import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createClassifier } from "./network";

function model() {
  const data = readFileSync(new URL("./mnist-v1.bin", import.meta.url));
  return new Float32Array(Uint8Array.from(data).buffer);
}

function raster(ink: (x: number, y: number) => boolean) {
  return Float32Array.from({ length: 28 * 28 }, (_, n) =>
    Number(ink((n % 28) - 13.5, Math.floor(n / 28) - 13.5)),
  );
}

describe("紙單內建數字辨識", () => {
  it("重複使用工作區時不會殘留上一格墨跡", () => {
    const predict = createClassifier(model());
    const zero = raster((x, y) => {
      const radius = Math.hypot((x + y * 0.14) / 7, y / 9);
      return radius >= 0.78 && radius <= 1.21;
    });
    const one = raster((x, y) => Math.abs(x + y * 0.16) < 1.55 && Math.abs(y) < 10);
    const first = predict(zero);
    expect(first.digit).toBe(0);
    expect(first.confidence).toBeGreaterThan(0.9);
    expect(predict(one).digit).toBe(1);
    expect(predict(zero)).toEqual(first);
  });
  it("拒絕殘缺權重、無效數值或錯誤尺寸", () => {
    const weights = model();
    const predict = createClassifier(weights);
    expect(() => predict(new Float32Array(28))).toThrow("尺寸");
    expect(() => createClassifier(weights.subarray(1))).toThrow("模型不完整");
    weights[8] = NaN;
    expect(() => createClassifier(weights)).toThrow("模型不完整");
  });
});
