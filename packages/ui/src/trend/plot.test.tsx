import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Trend } from "../Trend";
import { prepare } from "./data";
import { scale } from "./scale";

describe("trend cursor and curve boundaries", () => {
  it.each([true, false])("follows sample times across resizes (compact %s)", (compact) => {
    const data = prepare([
      {
        name: "水溫",
        points: [
          { date: "2026-12-01", value: 0 },
          { date: "2026-12-02", value: null },
          { date: "2026-12-10", value: 3 },
        ],
      },
    ]);
    for (const width of [234, 860]) {
      const axes = scale(data, width, 136, 1, compact);
      const positions = data.frames.map((frame) => axes.x(frame.time));
      expect(positions.map(axes.frameAt)).toEqual([0, 1, 2]);
      // A gap still has two real endpoints. On an exact tie, stop at the earlier one.
      const midpoint = (positions[1] + positions[2]) / 2;
      expect(axes.frameAt(midpoint)).toBe(1);
      expect(axes.frameAt(midpoint + 1)).toBe(2);
      expect(axes.frameAt(-10)).toBe(0);
      expect(axes.frameAt(width + 10)).toBe(2);
    }
  });

  it("keeps simultaneous readings selectable anywhere on a single-time plot", () => {
    const data = prepare([
      {
        name: "均重",
        points: [
          { date: "2026-12-01T16:00:00Z", value: 14 },
          { date: "2026-12-02", value: 15 },
        ],
      },
    ]);
    const axes = scale(data, 290, 120, 1, true);
    expect(axes.dates).toEqual([{ x: (axes.left + axes.right) / 2, label: "2026/12/02 00:00:00" }]);
    expect([0, 145, 290].map(axes.frameAt)).toEqual([0, 0, 0]);
  });

  it("closes each shaded segment and keeps its endpoints in a dense series", () => {
    const points = Array.from({ length: 100 }, (_, i) => ({
      date: new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString(),
      value: i === 40 ? null : i,
    }));
    // A repeat at minute 70 starts the third segment, even at the same x coordinate.
    points.splice(71, 0, { ...points[70], value: 71 });
    const html = renderToStaticMarkup(
      <Trend unit="g" label="均重" series={[{ name: "安南", points }]} />,
    );
    const plot = html.slice(html.indexOf('class="trend-plot"'));
    const area = plot.match(/<path d="([^"]+)" stroke="none"/)?.[1];
    expect(area?.match(/[MZ]/g)).toEqual(["M", "Z", "M", "Z", "M", "Z"]);
    expect(plot.match(/<circle/g)).toHaveLength(6);
  });
});
