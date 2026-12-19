import { describe, expect, it } from "vitest";
import { ApiError } from "@/api/client";
import { reportData } from "./reportData";

describe("報表背景重讀", () => {
  const data = { pond: "12E-1" };
  it("讀取成功、斷線或服務暫時失效，沿用該條件已有的快照", () => {
    for (const error of [null, new ApiError(0, "offline"), new ApiError(503, "busy")]) {
      expect(reportData({ data, error })).toBe(data);
      expect(reportData({ data: undefined, error })).toBeUndefined();
    }
  });
  it("失去存取權、選擇不再有效或非預期錯誤均不沿用快照", () => {
    for (const error of [
      new ApiError(401, ""),
      new ApiError(403, ""),
      new ApiError(404, ""),
      new ApiError(422, ""),
      new Error("invalid"),
    ]) {
      expect(reportData({ data, error })).toBeUndefined();
    }
  });
});
