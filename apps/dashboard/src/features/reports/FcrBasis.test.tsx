import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { FCRBasis } from "@/api/types";
import { FcrBasis } from "./FcrBasis";

const basis: FCRBasis = {
  previous: {
    lastWeightDate: "2026-12-26",
    meanWeightG: 8.125,
    estimatedCount: 100,
    estimateDate: "2026-12-21",
    biomassG: 812.5,
  },
  current: {
    lastWeightDate: "2027-01-25",
    meanWeightG: 10,
    estimatedCount: 100,
    estimateDate: "2026-12-21",
    biomassG: 1000,
  },
  gainG: 187.5,
  offeredG: 0,
  completeDays: 28,
  incompleteDays: 2,
};
const metrics = {
  month: "2027-01",
  fcrStart: "2026-12-26",
  fcrEnd: "2027-01-25",
  fcr: 0,
  fcrBasis: basis,
};

describe("池期 FCR 核對", () => {
  it("整期未選月份時不產生空白區塊", () => {
    expect(renderToStaticMarkup(<FcrBasis metrics={{ ...metrics, month: "" }} />)).toBe("");
    expect(renderToStaticMarkup(<FcrBasis metrics={{ month: "2027-01" }} />)).toBe("");
  });
  it("前後月可跨年，沿用尾數時保留原始推估日，實投與 FCR 為零仍顯示", () => {
    const html = renderToStaticMarkup(<FcrBasis metrics={metrics} />);
    expect(html).toContain('<details class="fcr-basis">');
    expect(html).toContain("<summary>");
    expect(html).toContain("前月 2026-12");
    expect(html).toContain("本月 2027-01");
    expect(html.match(/2026-12-21/g)).toHaveLength(2);
    expect(html).toContain("8.125");
    expect(html).toContain("812.5");
    expect(html).toContain("1,000");
    expect(html).toContain("2026-12-26 次日起至 2027-01-25（含）");
    expect(html).toContain("已知實投 g</dt><dd>0</dd>");
    expect(html).toContain("推估增重 g</dt><dd>187.5</dd>");
    expect(html).toContain("飼料轉換率 FCR</dt><dd>0</dd>");
    expect(html).toContain("完整 28 天");
    expect(html).toContain("缺漏 2 天");
    expect(html).toContain("缺值不補零");
  });
  it("保留無法比對的原因，只有本月估值時不誤報已核對零天", () => {
    const html = renderToStaticMarkup(
      <FcrBasis
        metrics={{
          month: "2027-01",
          fcrReason: "前月或本月缺少有效秤重",
          fcrBasis: { previous: {}, current: basis.current, completeDays: 0, incompleteDays: 0 },
        }}
      />,
    );
    expect(html).toContain("前月或本月缺少有效秤重");
    expect(html).toContain("2027-01-25");
    expect(html).toContain("未填");
    expect(html).not.toContain("完整 0 天");
    expect(html).not.toContain("缺漏 0 天");
  });
  it("沒有區間實投不補零，負增重照實呈現", () => {
    const html = renderToStaticMarkup(
      <FcrBasis
        metrics={{
          ...metrics,
          fcr: undefined,
          fcrReason: "全池推估重量未增加或無法計算",
          fcrBasis: {
            ...basis,
            offeredG: undefined,
            gainG: -3,
            completeDays: 0,
            incompleteDays: 30,
          },
        }}
      />,
    );
    expect(html).toContain("已知實投 g</dt><dd>未填</dd>");
    expect(html).toContain("推估增重 g</dt><dd>-3</dd>");
    expect(html).toContain("飼料轉換率 FCR</dt><dd>—</dd>");
    expect(html).toContain("全池推估重量未增加或無法計算");
    expect(html).toContain("完整 0 天");
    expect(html).toContain("缺漏 30 天");
  });
});
