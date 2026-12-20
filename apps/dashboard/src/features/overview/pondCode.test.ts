import { describe, expect, it } from "vitest";
import { readPondLink } from "./pondCode";
import type { Pond } from "@/api/types";

describe("池標 QR", () => {
  const ponds = [{ site: "hualien", code: "12E-1" }] as Pond[];
  const origin = "https://pond.example";
  it("只從現有場域資料解析池號及別名", () => {
    expect(readPondLink(origin + "/p/hualien/E1", origin, ponds)).toBe(ponds[0]);
  });
  it.each([
    "https://external.example/p/hualien/E1",
    "javascript:alert(1)",
    origin + "/p/annan/E1",
    origin + "/p/hualien/E2",
    origin + "/p/hualien/E1?to=x",
    origin + "/p/hualien/E1#next",
  ])("拒絕不符的標籤 %s", (text) => {
    expect(readPondLink(text, origin, ponds)).toBeUndefined();
  });
});
