import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { adjacentPond, planViewBox, pondCodes, pondLayout } from "./geometry";
import { SitePlan } from "./SitePlan";

const arrows = ["ArrowUp", "ArrowRight", "ArrowDown", "ArrowLeft"];

describe("numbered ponds in the two field references", () => {
  it("keeps the Annan spawning gaps and the actual corridor order", () => {
    const codes = pondCodes("annan");
    expect(codes).toHaveLength(72);
    expect(codes.filter((code) => code.startsWith("SP"))).toEqual([
      "SP9",
      "SP8",
      "SP7",
      "SP6",
      "SP5",
      "SP2",
      "SP1",
    ]);
    const corridor = pondLayout.annan
      .filter((pond) => pond.code.startsWith("NR4-"))
      .sort((a, b) => a.x - b.x);
    expect(corridor.map((pond) => pond.code)).toEqual(
      [12, 1, 2, 3, 4, 11, 5, 6, 7, 8, 9, 10, 13].map((index) => `NR4-${index}`),
    );
    expect(codes.slice(0, 3)).toEqual(["NR3-6", "NR2-6", "NR1-6"]);
    expect(codes).toContain("LR10");
    expect(codes).toContain("RW2");
    expect(codes).toContain("D6");
  });

  it("excludes Hualien reservoirs and keeps reversed left/right numbering", () => {
    expect(pondCodes("hualien")).toEqual([
      "12C-1",
      "12B-1",
      "12A-1",
      "12C-2",
      "12B-2",
      "12A-2",
      "12F-1",
      "12E-1",
      "12D-1",
      "12F-2",
      "12E-2",
      "12D-2",
      "2-1",
      "2-2",
      "6-6",
      "6-5",
      "6-4",
      "6-3",
      "6-2",
      "6-1",
    ]);
  });

  it("moves along the chosen lane without jumping to a near-parallel column", () => {
    const slot = pondLayout.annan.find((pond) => pond.code === "NR1-6");
    if (!slot) throw new Error("NR1-6 is missing");
    expect(adjacentPond("annan", slot, "ArrowUp")).toBeUndefined();
    expect(adjacentPond("annan", slot, "ArrowLeft")?.code).toBe("NR2-6");
    expect(adjacentPond("annan", slot, "ArrowDown")?.code).toBe("NR1-5");
  });

  for (const site of ["annan", "hualien"] as const) {
    const slots = pondLayout[site];

    it(`gives each ${site} pond a unique non-overlapping surface inside the plan`, () => {
      const [x = 0, y = 0, w = 0, h = 0] = planViewBox.split(" ").map(Number);
      expect(new Set(pondCodes(site)).size).toBe(slots.length);
      for (const pond of slots) {
        expect(pond.x - pond.width / 2).toBeGreaterThanOrEqual(x);
        expect(pond.y - pond.height / 2).toBeGreaterThanOrEqual(y);
        expect(pond.x + pond.width / 2).toBeLessThanOrEqual(x + w);
        expect(pond.y + pond.height / 2).toBeLessThanOrEqual(y + h);
        const overlaps = slots.filter(
          (candidate) =>
            candidate !== pond &&
            Math.abs(pond.x - candidate.x) < (pond.width + candidate.width) / 2 &&
            Math.abs(pond.y - candidate.y) < (pond.height + candidate.height) / 2,
        );
        expect(overlaps, pond.code).toEqual([]);
      }
    });

    it(`allows moving to every pond from any ${site} selection using just arrow keys`, () => {
      for (const start of slots) {
        const reachable = new Set([start]);
        for (const pond of reachable) {
          for (const key of arrows) {
            const next = adjacentPond(site, pond, key);
            if (next) reachable.add(next);
          }
        }
        expect(reachable.size, start.code).toBe(slots.length);
        expect(adjacentPond(site, start, "Home")).toBe(slots[0]);
        expect(adjacentPond(site, start, "End")).toBe(slots.at(-1));
      }
    });
  }

  it("keeps missing telemetry distinct from empty ponds and supplies a single tab stop", () => {
    const html = renderToStaticMarkup(
      createElement(SitePlan, {
        site: "hualien",
        selected: "12E-1",
        ponds: [
          { code: "12E-1", status: "active", attention: true },
          { code: "2-1", status: "empty" },
        ],
        onSelect: () => undefined,
      }),
    );
    expect(html.match(/role="button"/g)).toHaveLength(20);
    expect(html.match(/tabindex="0"/gi)).toHaveLength(1);
    expect(html).toContain('aria-label="12E-1，十二池區，養殖中，待處理"');
    expect(html).toContain('aria-label="2-1，二池區，空池"');
    expect(html).toContain('aria-label="2-2，二池區，未同步"');
  });
});
