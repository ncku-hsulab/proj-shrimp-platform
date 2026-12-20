import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Board, Pond, Shipment } from "@/api/types";
import { Context, type AppContext } from "@/app/context";
import { newDraft, type Draft } from "@/features/editor/draft";
import { serialize } from "@/features/editor/serialize";
import { OperationFields } from "@/features/editor/OperationFields";
import { isZeroReceipt, shipmentFacts } from "./shipment";

const shipment: Shipment = {
  source: "annan",
  target: "hualien",
  id: "order",
  pond: "LR2",
  at: "2028-02-01T08:00:00+08:00",
  batchId: "lot",
  sent: 28,
  sentStage: "PL15",
  sender: "示範",
  basis: "counted",
  sex: "mixed",
};
const holding: Pond = {
  code: "12A-1",
  site: "hualien",
  status: "holding",
  version: 8,
  cycleId: "held",
  zone: "合成",
  attention: false,
  tagged: 0,
  todayFeeds: 0,
  todayGrams: 0,
  hasWeight: false,
  otherUnits: false,
  holdings: [{ batchId: "other", count: 50, sex: "mixed" }],
};
const open: Pond = { ...holding, code: "12B-2", status: "active", cycleId: "current", version: 4 };
const board: Board = {
  ponds: [
    holding,
    { ...holding, code: "12A-2", status: "disabled", cycleId: undefined, holdings: [] },
  ],
  batches: [
    {
      id: "lot",
      name: "測試批次",
      family: "家系甲",
      generation: "F3",
      mother: "A001",
      stage: "PL12",
    },
  ],
  shipments: [shipment],
  now: "2028-02-01T12:00:00+08:00",
  revision: 7,
};
const withDestination = { ...board, ponds: [...board.ponds, open] };
const request = { pond: holding, shipment };
const fresh = () => newDraft(request, "receive");

function fields(draft: Draft, source = board) {
  return renderToStaticMarkup(
    <Context.Provider value={{ board: source } as AppContext}>
      <OperationFields draft={draft} request={request} kind="receive" change={() => {}} />
    </Context.Provider>,
  );
}

describe("跨場實收", () => {
  it("無可用池位可確認零實收，未輸入不等於零", () => {
    const draft = fresh();
    expect(draft.entry).toMatchObject({ site: "hualien", pond: "", version: 0 });
    expect(draft.entry.cycleId).toBeUndefined();
    expect(isZeroReceipt("")).toBe(false);
    expect(isZeroReceipt("  ")).toBe(false);
    expect(fields(draft)).toContain("收方目前無可分配的池位");
    expect(() => serialize("receive", draft, request, board)).toThrow("實收尾數");
    draft.values.received = "28";
    expect(() => serialize("receive", draft, request, board)).toThrow("無可分配的池位");
    draft.values.received = "0";
    draft.values.explanation = " ";
    expect(() => serialize("receive", draft, request, board)).toThrow("差額說明");
  });
  it.each(["0", "00", "0.0"])("實收 %s 不帶入隱藏分配或階段，差額須可查", (value) => {
    const draft = fresh();
    draft.values.received = value;
    draft.values.receivedStage = "PL16";
    draft.values.explanation = " 尚未收到 ";
    draft.destinations = [{ pond: open.code, count: "28", version: 4, sex: "" }];
    for (const source of [board, withDestination]) {
      const html = fields(draft, source);
      expect(html).not.toContain("目的池 1");
      expect(html).not.toContain('name="receivedStage"');
      expect(html).toContain("零實收只保留交接單");
      const result = serialize("receive", draft, request, source);
      expect(result.entry).toMatchObject({ site: "hualien", pond: "", version: 0 });
      expect(result.entry.cycleId).toBeUndefined();
      expect(result.command).toEqual({
        kind: "receive",
        data: {
          shipmentId: shipment.id,
          received: 0,
          destinations: [],
          basis: "estimated",
          explanation: "尚未收到",
        },
      });
    }
  });
  it("簽收可查送出階段，實際到池階段不取代送方，分配後才帶入目的池的池期", () => {
    const draft = fresh();
    const html = fields(draft, withDestination);
    expect(html).toContain("家系 家系甲 · 代數 F3 · 母蝦眼標 A001 · 移出階段 PL15");
    expect(html).toContain('name="receivedStage"');
    expect(shipmentFacts(board.batches[0], { ...shipment, sentStage: undefined })).not.toContain(
      "PL12",
    );
    draft.values.received = "28";
    draft.destinations = [{ pond: open.code, count: "28", version: 4, sex: "" }];
    const first = serialize("receive", draft, request, withDestination);
    expect(first.entry).toMatchObject({ version: 4, pond: open.code, cycleId: "current" });
    expect(JSON.stringify(first.command)).not.toContain("receivedStage");
    draft.values.receivedStage = " PL16 ";
    const next = serialize("receive", draft, request, withDestination);
    expect(next.command.data).toMatchObject({ receivedStage: "PL16" });
    expect(shipment.sentStage).toBe("PL15");
    draft.values.receivedStage = "a".repeat(25);
    expect(() => serialize("receive", draft, request, withDestination)).toThrow("24 字");
  });
  it("不接受不符場別的草稿、不可用的分池或非整數尾數", () => {
    const draft = fresh();
    draft.values.received = "28";
    draft.destinations = [{ pond: holding.code, count: "28", version: 8, sex: "" }];
    expect(() => serialize("receive", draft, request, withDestination)).toThrow("目的池已無法接收");
    draft.values.received = "27.5";
    expect(() => serialize("receive", draft, request, withDestination)).toThrow("非負整數");
    draft.entry.site = "annan";
    expect(() => serialize("receive", draft, request, withDestination)).toThrow("收方場別");
  });
});
