import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect, vi } from "vitest";
import { Context, type AppContext } from "@/app/context";
import { WorkspaceState } from "@/app/state";
import type { Batch, Board, Pond, Session, Shipment } from "@/api/types";
import { Transfers } from "./Transfers";
import { orderIndex, filterOrders } from "./orders";

vi.mock("@/app/routing/RouteFrame", () => ({ useRoutePath: () => "/transfers" }));
vi.mock("@/hooks/useJump", () => ({ useJump: () => ({}) }));
const lot: Batch = {
  id: "lot",
  name: "A-01",
  family: "家系甲",
  generation: "F2",
  mother: "T-08",
  stage: "批次初始階段",
};
const admin: Session = { name: "示範", role: "admin", demo: true };
const pending: Shipment = {
  id: "dispatch",
  batchId: "lot",
  at: "2027-02-28T19:20:00Z",
  pond: "LR3",
  source: "annan",
  target: "hualien",
  basis: "estimated",
  sender: "送方甲",
  sex: "mixed",
  sent: 24,
  sentStage: "PL11",
};
const incoming: Shipment = {
  ...pending,
  id: "in",
  source: "hualien",
  target: "annan",
  pond: "12D-2",
};
const signed: Shipment = {
  ...pending,
  id: "signed",
  receiver: "收方乙",
  received: 26,
  arrivedAt: "2027-03-01T08:35:00+08:00",
  receipt: {
    shipmentId: "signed",
    received: 26,
    basis: "counted",
    receivedStage: "PL12",
    explanation: "到場清點",
    destinations: [
      { pond: "12B-1", count: 12, version: 1 },
      { pond: "12E-2", count: 14, version: 1 },
    ],
  },
};
const zero: Shipment = { ...pending, id: "zero", received: 0, explanation: "交接待核" };
const exact: Shipment = { ...pending, id: "exact", received: 24 };
const rows = [pending, incoming, signed, zero, exact];
const holding: Pond = {
  code: "12B-1",
  site: "hualien",
  status: "holding",
  zone: "示範",
  version: 1,
  holdings: [],
  todayFeeds: 0,
  todayGrams: 0,
  tagged: 0,
  attention: false,
  hasWeight: false,
  otherUnits: false,
};

function display(shipment: Shipment, user = admin) {
  const board: Board = {
    now: pending.at,
    revision: 1,
    ponds: [holding],
    shipments: [shipment],
    batches: [lot],
  };
  return renderToStaticMarkup(
    <Context.Provider value={{ board, user, site: "hualien", selected: holding } as AppContext}>
      <WorkspaceState>
        <Transfers />
      </WorkspaceState>
    </Context.Provider>,
  );
}

describe("跨場交接清單", () => {
  it("優先列出登入者可以簽收的交接，保留兩場已簽資料與原本排序", () => {
    const sorted = orderIndex(rows, [lot], { ...admin, role: "operator", site: "annan" });
    expect(sorted.map((r) => r.shipment.id)).toEqual(["in", "dispatch", "signed", "zero", "exact"]);
    expect(rows[0]).toBe(pending);
    const all = filterOrders(sorted, "all", "both", "");
    expect(all.counts).toEqual({ all: 5, waiting: 2, received: 3, difference: 2 });
    expect(filterOrders(sorted, "received", "both", "").rows.map((r) => r.delta)).toEqual([
      2, -24, 0,
    ]);
    expect(filterOrders(sorted, "difference", "both", "").rows.map((r) => r.delta)).toEqual([
      2, -24,
    ]);
    expect(filterOrders(sorted, "waiting", "annan", "").rows.map((r) => r.shipment.id)).toEqual([
      "dispatch",
    ]);
  });
  it("可交叉搜尋方向、實際日期、母蝦、到池、收方、階段與差額說明", () => {
    const index = orderIndex(rows, [lot], admin);
    const query = "Ｔ-08   12b-1 收方乙 2027-03-01 清點 PL12";
    const result = filterOrders(index, "received", "annan", query);
    expect(result.rows.map((r) => r.shipment.id)).toEqual(["signed"]);
    expect(result.counts).toEqual({ all: 1, waiting: 0, received: 1, difference: 1 });
    expect(filterOrders(index, "all", "hualien", query).rows).toHaveLength(0);
    expect(filterOrders(index, "all", "both", "批次初始階段").rows).toHaveLength(0);
    expect(index[0].sentAt).toBe("2027-03-01 03:20");
  });
  it("明細並列雙方計數依據、差額與實際目的池，不將零實收列作待簽", () => {
    const result = display(signed);
    for (const value of [
      "估算",
      "實點",
      "PL11",
      "PL12",
      "12B-1",
      "12E-2",
      "到場清點",
      "+2 尾",
      "母蝦眼標",
      "T-08",
    ])
      expect(result).toContain(value);
    expect(result).not.toContain("批次初始階段");
    const none = display(zero);
    expect(none).toContain("零實收，未分配池位");
    expect(none).toContain("-24 尾");
    expect(none).not.toContain("簽收與分池");
  });
  it("原單識別碼或分配合計不合時，不把未核對明細連到池位", () => {
    for (const receipt of [
      { ...signed.receipt!, shipmentId: "wrong" },
      { ...signed.receipt!, destinations: signed.receipt!.destinations.slice(0, 1) },
    ]) {
      const result = display({ ...signed, receipt });
      expect(result).toContain("分池資料與實收尚未核對");
      expect(result).not.toContain("12B-1");
    }
  });
  it("只有收方可簽。全無可用池時仍能簽收零尾", () => {
    const receiver = display(pending);
    expect(receiver).toContain("收方目前無可分配的池位");
    expect(receiver).toContain("簽收與分池");
    const sender = display(pending, { ...admin, role: "operator", site: "annan" });
    expect(sender).toContain("等待收方簽收");
    expect(sender).not.toContain("簽收與分池");
    const readOnly = display(pending, { ...admin, role: "viewer" });
    expect(readOnly).not.toContain("建立送出單");
    expect(readOnly).not.toContain("簽收與分池");
  });
});
