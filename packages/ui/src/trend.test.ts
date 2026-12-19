import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Trend, type TrendProps, type TrendPoint } from "./Trend";

const point = (date: string, value: number | null): TrendPoint => ({ date, value });
function render(points: TrendPoint[], attrs: Partial<TrendProps> = {}) {
  return renderToStaticMarkup(
    createElement(Trend, {
      unit: "g",
      label: "均重",
      series: [{ name: "安南", points }],
      ...attrs,
    }),
  );
}

function curves(html: string) {
  const nodes = Array.from(html.matchAll(/<path [^>]*class="trend-curve"[^>]*>/g));
  return nodes.map(([node]) => node.match(/ d="([^"]*)"/)?.[1] ?? "");
}

describe("time-series plot", () => {
  it("sorts independently of input and uses elapsed time, never the array index", () => {
    const points = [point("2026-12-05", 4), point("2026-12-01", 1), point("2026-12-02", 2)];
    const html = render(points);
    const [path] = curves(html);
    const xs = Array.from(path.matchAll(/[ML]([\d.]+)/g), (m) => Number(m[1]));
    expect(xs).toHaveLength(3);
    expect((xs[1] - xs[0]) / (xs[2] - xs[0])).toBeCloseTo(0.25, 3);
    expect(points[0].date).toBe("2026-12-05");
    expect(html).toContain('aria-label="均重"');
    expect(html).toContain("2026/12/05，安南 4.0 g");
  });

  it("leaves a gap for a missing observation while keeping a zero measurement", () => {
    const html = render([
      point("2026-12-01", 5),
      point("2026-12-02", 4),
      point("2026-12-03", null),
      point("2026-12-04", 0),
    ]);
    expect(curves(html)[0].match(/[ML]/g)).toEqual(["M", "L", "M"]);
    expect(html).toContain("安南 0.0 g");
    expect(html).toContain('max="4"');
  });

  it("shows no controls for missing, unparseable or non-finite data", () => {
    for (const values of [
      [],
      [point("2026-12-01", null)],
      [point("2026-02-31", 8), point("broken", 10), point("2026-02-01", Infinity)],
    ]) {
      const html = render(values);
      expect(html).toContain("尚無量測資料");
      expect(html).not.toContain('type="range"');
    }
  });

  it("supports a single nonzero, negative or zero observation", () => {
    for (const value of [0, 13.21, -4.25]) {
      const html = render([point("2026-12-01", value)], { decimals: 2 });
      expect(html).not.toMatch(/NaN|Infinity/);
      expect(html).toContain(`${value.toFixed(2)} g`);
      expect(curves(html)[0]).toMatch(/^M[\d.]+ [\d.]+$/);
      expect(html).toContain('max="1"');
    }
  });

  it("keeps independently timed lines, distinguishing an absent row from an explicit null", () => {
    const html = render([], {
      series: [
        { name: "安南", points: [point("2026-12-01", 2), point("2026-12-03", 3)] },
        { name: "花蓮", points: [point("2026-12-02", 1), point("2026-12-03", null)] },
        { name: "對照", color: "#374957", points: [point("2026-12-01", 1)] },
      ],
    });
    expect(curves(html)[0].match(/[ML]/g)).toEqual(["M", "L"]);
    expect(html).toContain("安南 3.0 g，花蓮 缺測，對照 無紀錄");
    expect(html).toContain('stroke="#374957"');
    expect(html).toContain('max="3"');
  });

  it("combines equivalent instants and keeps repeat readings and distinct notes", () => {
    const html = render(
      [
        { ...point("2026-12-18T16:00:00Z", 1), note: "初測" },
        { ...point("2026-12-19", 2), note: "複測" },
        point("2026-12-19T00:00:00", 3),
        point("2026-12-19T00:00:00+08:00", 4),
      ],
      { decimals: 0 },
    );
    expect(html).toContain('max="1"');
    expect(html).toContain("2026/12/19 00:00:00，安南 1 g 初測，安南 2 g 複測，安南 3 g，安南 4 g");
    expect(curves(html)[0]).not.toContain("L");
  });

  it("shows distinct local times for in-day observations and midnight crossings", () => {
    const html = render([point("2026-12-01T15:30:00Z", 1), point("2026-12-02T15:30:00Z", 3)]);
    expect(html).toContain("12/01 23:30");
    expect(html).toContain("12/02 23:30");
  });

  it("preserves the full curve but bounds marker count for dense sensor series", () => {
    const html = render(
      Array.from({ length: 500 }, (_, i) =>
        point(new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString(), i),
      ),
    );
    expect(curves(html)[0].match(/[ML]/g)).toHaveLength(500);
    expect(html.match(/<circle/g)?.length).toBeLessThan(10);
  });
});
