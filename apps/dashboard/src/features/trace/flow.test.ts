import { describe, it, expect } from "vitest";
import type { Event, Leg, Receipt, Shipment, Stay, Trace } from "@/api/types";
import { buildFlow, groupLegs, shipmentState } from "./flow";
import { placeFlow, nodeHeight } from "./layout";

const at = "2026-10-12T09:30:00+08:00";
function leg(
  eventId: string,
  reason: string,
  pond: string,
  delta: number,
  extra: Partial<Leg> = {},
): Leg {
  return {
    eventId,
    reason,
    pond,
    delta,
    sex: "mixed",
    cycleId: "cycle-" + pond,
    site: pond.startsWith("12") ? "hualien" : "annan",
    at,
    ...extra,
  };
}
function trace(legs: Leg[]): Trace {
  const stays = new Map<string, Stay>();
  for (const l of legs) {
    const stay = stays.get(l.cycleId) ?? {
      site: l.site,
      pond: l.pond,
      first: at,
      last: at,
      cycleId: l.cycleId,
      count: 0,
      samples: [],
    };
    stay.count += l.delta;
    stays.set(l.cycleId, stay);
  }
  return { legs, stays: [...stays.values()] };
}
const origin = leg("stock", "stock", "LR1", 120);
const send = leg("dispatch", "send", "LR1", -100);
const credits = [leg("receipt", "receive", "12A-1", 40), leg("receipt", "receive", "12A-2", 50)];
const order: Shipment = {
  id: send.eventId,
  batchId: "b",
  source: "annan",
  target: "hualien",
  pond: send.pond,
  at,
  sent: 100,
  basis: "counted",
  sex: "mixed",
  sender: "測試",
};
const receipt: Receipt = {
  shipmentId: send.eventId,
  received: 90,
  basis: "counted",
  destinations: credits.map((l) => ({ pond: l.pond, count: l.delta, version: 1 })),
};
function received(data: Receipt): Event {
  return {
    actor: "測試",
    site: "hualien",
    at,
    kind: "receive",
    source: "manual",
    batchId: "b",
    id: "receipt",
    summary: "簽收",
    pond: data.destinations[0]?.pond ?? "",
    recorded: at,
    data: { receive: data },
  };
}
const checked = { ...order, received: 90, receipt };
describe("養殖批次分養流向", () => {
  it("以作業編號合併同秒異動，池期去向不會重複原單總量", () => {
    const t = trace([
      origin,
      leg("x", "retain", "LR1", -20),
      leg("x", "retain", "NR2-1", 20),
      send,
      ...credits,
    ]);
    expect(groupLegs(t.legs)).toHaveLength(4);
    const f = buildFlow("b", t, [checked], [received(receipt)]);
    expect(f.nodes).toHaveLength(6);
    expect(f.focus).toBe("shipment/dispatch");
    expect(f.links.map((l) => l.count)).toEqual([120, 20, 100, 40, 50]);
    expect(f.nodes.find((n) => n.title === "LR1")?.stay?.count).toBe(0);
    expect(f.nodes.find((n) => n.title === "NR2-1")?.caption).toContain("留種");
    expect(f.nodes.find((n) => n.id === f.focus)?.value).toBe("差額 -10 尾");
    expect(f.links.filter((l) => l.from === f.focus).map((l) => l.to)).toEqual([
      "cycle/cycle-12A-1",
      "cycle/cycle-12A-2",
    ]);
  });
  it("同時間與相同尾數仍不得猜測跨場簽收來源", () => {
    const t = trace([origin, send, ...credits]);
    const original = received(receipt);
    for (const events of [
      [],
      [{ ...original, batchId: "other" }],
      [{ ...original, replacedBy: "new" }],
      [received({ ...receipt, shipmentId: "other" })],
      [original, { ...original, id: "duplicate" }],
      [received({ ...receipt, destinations: [{ pond: "12A-1", count: 90, version: 0 }] })],
    ]) {
      const f = buildFlow("b", t, [checked], events);
      expect(f.links.filter((l) => l.from === "shipment/dispatch")).toHaveLength(0);
      expect(f.links.filter((l) => l.uncertain)).toHaveLength(2);
      expect(f.nodes.find((n) => n.kind === "unlinked")?.title).toBe("來源待核");
      expect(f.nodes.find((n) => n.shipment)?.issue).toContain("未連接");
    }
  });
  it("待簽與零實收分開，不創造收方池位", () => {
    const t = trace([origin, send]);
    const r = { ...receipt, received: 0, destinations: [], explanation: "待查" };
    const zero = { ...order, received: 0, receipt: r, explanation: r.explanation };
    expect(shipmentState(order)).toBe("待簽收");
    expect(shipmentState(zero)).toBe("實收 0 尾");
    expect(shipmentState({ ...order, received: 101 })).toBe("差額 +1 尾");
    const f = buildFlow("b", t, [zero], [received(r)]);
    expect(f.nodes.filter((n) => n.kind === "pond")).toHaveLength(1);
    const node = f.nodes.find((n) => n.shipment);
    expect(node?.issue).toBeUndefined();
    expect(node?.receipt?.data.receive?.explanation).toBe("待查");
    expect(f.links.some((l) => l.from === node?.id)).toBe(false);
  });
  it("回流與同池分公母使用回線，不把重開池期合併", () => {
    const t = trace([
      origin,
      leg("split", "separate", "LR1", -120),
      leg("split", "separate", "LR1", 55, { sex: "female" }),
      leg("split", "separate", "LR1", 65, { sex: "male" }),
      leg("go", "transfer", "LR1", -10, { sex: "male" }),
      leg("go", "transfer", "LR2", 10, { sex: "male" }),
      leg("return", "transfer", "LR2", -5, { sex: "male" }),
      leg("return", "transfer", "LR1", 5, { sex: "male" }),
      leg("new", "transfer", "LR2", -5, { sex: "male" }),
      leg("new", "transfer", "LR1", 5, { sex: "male", cycleId: "reopened" }),
    ]);
    const f = buildFlow("b", t, [], []);
    expect(f.nodes.filter((n) => n.title === "LR1")).toHaveLength(2);
    expect(f.links.filter((l) => l.eventId === "split").map((l) => l.count)).toEqual([120]);
    const layout = placeFlow(f, 340);
    expect(layout.paths.filter((p) => p.reverse).map((p) => p.eventId)).toEqual([
      "split",
      "return",
    ]);
    expect(layout.paths.every((p) => !p.path.includes("NaN"))).toBe(true);
    expect(layout.width).toBeGreaterThan(340);
  });
  it("同池不同性別的簽收仍逐組核對，合併為同池期的一條路徑", () => {
    const rows = [
      leg("receipt", "receive", "12A-1", 40, { sex: "male" }),
      leg("receipt", "receive", "12A-1", 50, { sex: "female" }),
    ];
    const r: Receipt = {
      ...receipt,
      destinations: [
        { pond: "12A-1", count: 40, sex: "male", version: 0 },
        { pond: "12A-1", count: 50, sex: "female", version: 0 },
      ],
    };
    const f = buildFlow(
      "b",
      trace([origin, send, ...rows]),
      [{ ...checked, receipt: r }],
      [received(r)],
    );
    expect(f.links.filter((l) => l.from === "shipment/dispatch")).toMatchObject([{ count: 90 }]);
    expect(f.nodes.find((n) => n.title === "12A-1")?.stay?.count).toBe(90);
  });
  it("出口分錄與待核留在對應池，沒有分錄的池期也不暗示來源", () => {
    const t = trace([
      origin,
      leg("harvest", "harvest", "LR1", -15),
      leg("tag", "tag", "LR1", -1),
      leg("loss", "loss", "LR1", -3),
    ]);
    t.stays.push({
      pond: "LR4",
      site: "annan",
      first: at,
      last: at,
      count: 20,
      cycleId: "orphan",
      samples: [],
    });
    const f = buildFlow("b", t, [], []);
    expect(f.nodes.filter((n) => n.kind === "exit").map((n) => n.title)).toEqual([
      "收成",
      "上眼標",
      "減損",
    ]);
    expect(f.nodes.find((n) => n.title === "LR4")?.issue).toContain("來源待核");
    expect(f.links.some((l) => l.to === "cycle/orphan")).toBe(false);
  });
  it("多池分配時所有節點都在畫布內，且不重疊", () => {
    const t = trace([
      leg("origin", "stock", "LR1", 20),
      leg("go", "transfer", "LR1", -20),
      ...Array.from({ length: 20 }, (_, i) => leg("go", "transfer", "D" + i, 1)),
    ]);
    for (const width of [320, 820, 1760]) {
      const shape = placeFlow(buildFlow("b", t, [], []), width);
      expect(shape.paths).toHaveLength(21);
      for (const [i, a] of shape.nodes.entries()) {
        expect(a.x).toBeGreaterThanOrEqual(0);
        expect(a.y).toBeGreaterThanOrEqual(0);
        expect(a.x + shape.nodeWidth).toBeLessThanOrEqual(shape.width);
        expect(a.y + nodeHeight).toBeLessThanOrEqual(shape.height);
        for (const b of shape.nodes.slice(i + 1)) {
          expect(Math.abs(a.x - b.x) >= shape.nodeWidth || Math.abs(a.y - b.y) >= nodeHeight).toBe(
            true,
          );
        }
      }
    }
  });
});
