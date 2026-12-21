import { expect, it } from "vitest";
import { batchLabel, readableBatch } from "./batchLabel";
it("拆開批次與生日，保留註記", () => {
  expect(batchLabel("M01_20240229(南)")).toEqual({ code: "M01(南)", birth: "2024-02-29" });
  expect(readableBatch("M01_20240229")).toBe("M01 · 出生 2024/02/29");
});
it("異常日期與非日期代號不改寫", () => {
  for (const name of ["M01_20230229", "M01_202412311", "M01_示範01", "2024-01-01 放苗"])
    expect(batchLabel(name)).toEqual({ code: name });
});
