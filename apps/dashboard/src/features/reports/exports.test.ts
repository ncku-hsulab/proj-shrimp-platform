import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { createApi } from "@/api/client";
import type { Board, Detail, Event, Page, Pond, Shipment } from "@/api/types";
import { csv } from "@/lib/download";
import { workbookBlob, saveWorkbook } from "@/lib/workbook";
import { loadReport, reportCsv, reportSheets } from "./exports";

const cycle = { id: "cycle", openedAt: "2026-01-06T09:00:00+08:00" };
const month = "2026-02";
const at = "2026-02-27T11:00:00+08:00";
const pond: Pond = {
  site: "annan",
  code: "LR1",
  cycleId: cycle.id,
  status: "active",
  zone: "測試區",
  version: 1,
  attention: false,
  hasWeight: false,
  otherUnits: false,
  holdings: [],
  tagged: 0,
  todayFeeds: 0,
  todayGrams: 0,
};
function event(
  id: string,
  kind: Event["kind"],
  data: Event["data"],
  extra: Partial<Event> = {},
): Event {
  return {
    id,
    kind,
    data,
    site: pond.site,
    pond: pond.code,
    cycleId: cycle.id,
    at,
    recorded: at,
    actor: "測試",
    source: "manual",
    summary: id,
    ...extra,
  };
}
function fixture() {
  const calls: URL[] = [];
  const pages: Page[] = [{ items: [] }];
  const board: Board = {
    now: "2026-03-03T09:00:00+08:00",
    revision: 37,
    ponds: [pond],
    shipments: [],
    batches: [
      { id: "batch", name: "示範甲", family: "A", generation: "F1" },
      { id: "other", name: "不相關" },
    ],
  };
  const detail: Detail = {
    current: cycle.id,
    cycles: [cycle],
    recent: [],
    water: [],
    metrics: {
      month,
      growth: [],
      feeding: [],
      recordedDays: 0,
      missingOffers: 0,
      otherUnits: false,
      sampleDays: 0,
      fcrMissingDays: 0,
    },
  };
  let onPage = () => {};
  const api = createApi({
    baseUrl: "https://test.local",
    fetch: async (input, init) => {
      const req = input instanceof Request ? input : new Request(input, init);
      const url = new URL(req.url);
      calls.push(url);
      if (url.pathname.includes("/month/"))
        return Response.json({
          revision: 37,
          site: pond.site,
          month,
          asOf: "2026-02-28T23:59:59+08:00",
          generatedAt: board.now,
          rows: [
            { pond: pond.code, cycle: { ...cycle, id: "other" }, batchIds: ["other"] },
            { pond: "LR8", cycle: { ...cycle, id: "elsewhere" }, batchIds: ["other"] },
            {
              pond: pond.code,
              cycle,
              batchIds: ["batch"],
              status: "active",
              openingCount: 100,
              closingCount: 80,
              sent: 20,
            },
          ],
        });
      if (url.pathname.includes("/ponds/")) return Response.json(detail);
      if (url.pathname.endsWith("/board")) return Response.json(board);
      if (url.pathname.endsWith("/events")) {
        onPage();
        return Response.json(pages.shift());
      }
      throw new Error("非預期要求 " + url.pathname);
    },
  });
  return {
    api,
    board,
    detail,
    pages,
    calls,
    onPage: (fn: () => void) => {
      onPage = fn;
    },
  };
}

function records(sheets: ReturnType<typeof reportSheets>, name: string) {
  const sheet = sheets.find((s) => s.name === name);
  if (!sheet) throw new Error("找不到工作表 " + name);
  const [headers, ...rows] = sheet.rows;
  return rows.map((row) => Object.fromEntries(headers.map((key, i) => [String(key), row[i]])));
}

describe("單池匯出", () => {
  it("逐頁讀取指定池期有效作業，跨月夜班按作業日，保留原始用量與月結核對值", async () => {
    const { api, detail, pages, calls } = fixture();
    const shift = event(
      "shift",
      "feed",
      {
        observation: {
          feed: {
            mode: "meal",
            day: "2026-02-28",
            meal: 4,
            lines: [
              { code: "F1", unit: "kg", offered: 0.5, residual: 0, residualSeen: false },
              { code: "F2", unit: "mL", planned: 3 },
            ],
          },
        },
      },
      { at: "2026-03-01T00:20:00+08:00", note: "夜班" },
    );
    const sample = event(
      "sample",
      "sample",
      {
        observation: {
          sample: { sampleCount: 10, totalWeightG: 60, feedCode: "F1", estimatedCount: 100 },
        },
      },
      { batchId: "batch", note: "原始秤重" },
    );
    const journal = event(
      "journal",
      "journal",
      {
        observation: {
          journal: {
            kind: "monthly",
            text: "=月記",
            cause: "事由",
            action: "處理",
            result: "完成",
            waterChangePercent: 0,
          },
        },
      },
      { note: "覆核", supersedes: "old" },
    );
    const lab = event("lab", "lab", { lab: { reference: "T1", item: "項目", result: "pending" } });
    pages.splice(
      0,
      1,
      {
        items: [{ ...journal, id: "next", at: "2026-03-01T01:00:00+08:00" }, shift, sample],
        next: "sample",
      },
      {
        items: [
          lab,
          journal,
          { ...journal, id: "old", replacedBy: "journal" },
          event(
            "prev",
            "feed",
            { observation: { feed: { mode: "meal", day: "2026-01-31", meal: 1, stopped: true } } },
            { at: "2026-02-01T01:00:00+08:00" },
          ),
        ],
      },
    );
    Object.assign(detail.metrics, {
      growth: [
        {
          id: sample.id,
          date: "2026-02-27",
          batchId: "batch",
          weightG: 6,
          sex: "mixed",
          stockChanged: false,
        },
      ],
      feeding: [
        {
          date: "2026-02-28",
          meals: 1,
          offeredG: 500,
          stopped: false,
          missingOffers: 1,
          otherUnits: true,
        },
      ],
      fcrStart: "2026-01-31",
      fcrEnd: "2026-02-27",
      fcr: 2,
      fcrBasis: {
        previous: {
          lastWeightDate: "2026-01-31",
          meanWeightG: 5,
          estimatedCount: 100,
          estimateDate: "2026-01-22",
          biomassG: 500,
        },
        current: {
          lastWeightDate: "2026-02-27",
          meanWeightG: 6,
          estimatedCount: 100,
          estimateDate: "2026-02-27",
          biomassG: 600,
        },
        offeredG: 200,
        gainG: 100,
        completeDays: 27,
        incompleteDays: 0,
      },
    });
    const report = await loadReport(api, pond, cycle.id, month, true);
    expect(report).toMatchObject({
      site: "annan",
      pond: pond.code,
      month,
      period: cycle,
      revision: 37,
      demo: true,
      events: [journal, lab, sample, shift],
      water: [],
      metrics: detail.metrics,
      batches: [{ id: "batch" }],
    });
    const queried = calls.filter((u) => u.pathname.endsWith("/events"));
    expect(queried).toHaveLength(2);
    expect(Object.fromEntries(queried[1].searchParams)).toMatchObject({
      cycle: "cycle",
      pond: "LR1",
      site: "annan",
      from: "2026-02-01",
      to: "2026-03-01",
      before: "sample",
      limit: "300",
    });
    const sheets = reportSheets(report);
    expect(sheets.slice(0, 4).map((s) => s.name)).toEqual([
      "池期摘要",
      "抽樣秤重",
      "每日投料",
      "水質紀錄",
    ]);
    expect(records(sheets, "抽樣秤重")[0]).toMatchObject({
      "樣本總重 g": 60,
      樣本尾數: 10,
      料號: "F1",
      批次: "示範甲",
      備註: "原始秤重",
    });
    expect(records(sheets, "投料品項")).toMatchObject([
      {
        作業日: "2026-02-28",
        餐次: 4,
        料號: "F1",
        原始單位: "kg",
        實投: 0.5,
        殘餌: 0,
        看見殘餌: false,
      },
      { 料號: "F2", 原始單位: "mL", 原訂: 3, 實投: undefined },
    ]);
    expect(records(sheets, "每日投料")[0]).toMatchObject({ "實投 g": 500, 另有非重量單位: true });
    expect(records(sheets, "FCR 核對")[0]).toMatchObject({
      "上月均重 g/尾": 5,
      "上月估計總重 g": 500,
      "本月均重 g/尾": 6,
      "本月估計總重 g": 600,
      "區間實投 g": 200,
      "區間增重 g": 100,
      完整日數: 27,
      不完整日數: 0,
      FCR: 2,
    });
    expect(records(sheets, "池誌與月記")[0]).toMatchObject({
      類別: "池月記",
      記事: "=月記",
      處置: "處理",
      結果: "完成",
      備註: "覆核",
    });
    expect(records(sheets, "送檢紀錄")[0]).toMatchObject({ 送檢編號: "T1", 結果: "待回報" });
    expect(records(sheets, "作業明細")[0]).toMatchObject({
      作業編號: "journal",
      取代作業編號: "old",
    });
    expect(csv(reportCsv(sheets))).toContain('"\'=月記"');
    const file = await workbookBlob(sheets);
    const xlsx = unzipSync(new Uint8Array(await file.arrayBuffer()));
    expect(strFromU8(xlsx["xl/workbook.xml"])).toContain('name="投料品項"');
    expect(strFromU8(xlsx["xl/worksheets/sheet2.xml"])).toContain("原始秤重");
  });

  it("花蓮日總量按台北日期，區分停餌和未填，月末不多取一天", async () => {
    const { api, pages, calls } = fixture();
    const daily = { site: "hualien", pond: "12A-2", at: "2026-01-31T18:00:00Z" } as const;
    pages[0].items = [
      event("stop", "feed", { observation: { feed: { mode: "daily", stopped: true } } }, daily),
    ];
    const report = await loadReport(
      api,
      { ...pond, site: daily.site, code: daily.pond },
      cycle.id,
      month,
      false,
    );
    expect(calls.find((u) => u.pathname.endsWith("/events"))?.searchParams.get("to")).toBe(
      "2026-02-28",
    );
    expect(records(reportSheets(report), "投料品項")).toMatchObject([
      { 作業日: "2026-02-01", 填報方式: "每日總量", 停餌: true, 實投: undefined },
    ]);
  });

  it("分缸移入和跨場簽收按本池分配量入帳，保留原單總量及來源池期", async () => {
    const { api, pages, board, detail, calls } = fixture();
    detail.metrics.month = "";
    const destinations = [
      { pond: "LR2", count: 60, version: 1 },
      { pond: "LR1", count: 30, version: 2 },
    ];
    const receipt: Shipment["receipt"] = {
      shipmentId: "sent",
      basis: "counted",
      received: 90,
      destinations,
      explanation: "差 10",
      receivedStage: "到池",
    };
    board.shipments = [
      {
        id: "sent",
        batchId: "batch",
        source: "hualien",
        target: "annan",
        pond: "12A-2",
        sent: 100,
        received: 90,
        at,
        sentStage: "移出",
        arrivedAt: at,
        sex: "mixed",
        sender: "測試",
        basis: "counted",
        receipt,
      },
    ];
    pages[0].items = [
      event(
        "out",
        "move",
        { move: { count: 10, basis: "counted", reason: "loss" } },
        { note: "測試" },
      ),
      event(
        "in",
        "move",
        { move: { count: 90, basis: "counted", reason: "transfer", destinations } },
        { pond: "LR3", cycleId: "other" },
      ),
      event("receive", "receive", { receive: receipt }, { pond: "LR2", cycleId: "first" }),
    ];
    const report = await loadReport(api, pond, cycle.id, "", false);
    const req = calls.find((u) => u.pathname.endsWith("/events"));
    expect(req?.searchParams.has("from")).toBe(false);
    expect(req?.searchParams.has("to")).toBe(false);
    const sheets = reportSheets(report);
    expect(records(sheets, "群體流向與收成")).toMatchObject([
      {
        本池入帳尾數: 30,
        本池扣帳尾數: 0,
        原始場別: "花蓮場",
        原始池號: "12A-2",
        全單送出尾數: 100,
        全單實收尾數: 90,
        差額說明: "差 10",
        移出階段: "移出",
        到池階段: "到池",
        去向與分配: expect.stringContaining("LR2"),
      },
      { 本池入帳尾數: 30, 本池扣帳尾數: 0, 原始池號: "LR3", "原單總尾數（跨池勿加總）": 90 },
      { 本池淨異動尾數: -10, 本池入帳尾數: 0 },
    ]);
    expect(records(sheets, "作業明細")[0]).toMatchObject({
      原單池期: "first",
      報表池期: "cycle",
      報表池號: "LR1",
    });
    expect(records(sheets, "作業明細")[1]).toMatchObject({
      作業: "移入",
      原單池號: "LR3",
      報表池號: "LR1",
    });
  });

  it("同時量測的感測與人工水質可追溯至各自的有效作業", async () => {
    const { api, pages, detail } = fixture();
    const first = { kind: "routine", temperature: 25 } as const;
    const second = { kind: "retest", temperature: 25.5 } as const;
    detail.water = [
      { at, data: first },
      { at, data: second },
    ];
    pages[0].items = [
      event("second", "water", { observation: { water: second } }, { note: "複測備註" }),
      event("first", "water", { observation: { water: first } }, { source: "sensor" }),
    ];
    const report = await loadReport(api, pond, cycle.id, month, false);
    expect(records(reportSheets(report), "水質紀錄")).toMatchObject([
      { 作業編號: "first", "溫度 °C": 25, 來源: "sensor", 量測類別: "例行" },
      { 作業編號: "second", "溫度 °C": 25.5, 來源: "manual", 量測類別: "複測", 備註: "複測備註" },
    ]);
  });

  it("來源池到多池的扣帳僅算一次，與收成實秤重量分欄", async () => {
    const { api, pages } = fixture();
    const destinations = [
      { pond: "LR2", count: 3, version: 0 },
      { pond: "LR3", count: 7, version: 0 },
    ];
    pages[0].items = [
      event("sale", "harvest", {
        harvest: {
          count: 5,
          meanWeightG: 20,
          weightKg: 0.1,
          purpose: "food",
          boxes: 1,
          destination: "測試去向",
        },
      }),
      event("split", "move", {
        move: { reason: "transfer", basis: "counted", count: 10, destinations },
      }),
    ];
    const report = await loadReport(api, pond, cycle.id, month, false);
    const rows = records(reportSheets(report), "群體流向與收成");
    expect(rows).toMatchObject([
      { 本池淨異動尾數: -10, 本池入帳尾數: 0, 去向與分配: expect.stringMatching(/LR2.*LR3/) },
      { 本池淨異動尾數: -5, 去向與分配: "測試去向", "實秤總重 kg": 0.1, "均重 g/尾": 20 },
    ]);
  });

  it("月底尚在途的交接單不帶出次月實收資料", async () => {
    const { api, pages, board } = fixture();
    pages[0].items = [
      event("send", "move", { move: { reason: "send", count: 20, basis: "counted" } }),
    ];
    board.shipments = [
      {
        id: "send",
        batchId: "batch",
        source: "annan",
        target: "hualien",
        pond: "LR1",
        sent: 20,
        received: 0,
        at,
        arrivedAt: "2026-03-01T09:00:00+08:00",
        sex: "mixed",
        sender: "測試",
        basis: "counted",
        explanation: "次月說明",
      },
    ];
    const report = await loadReport(api, pond, cycle.id, month, false);
    expect(report.shipments[0].received).toBeUndefined();
    expect(report.shipments[0].explanation).toBeUndefined();
    expect(records(reportSheets(report), "群體流向與收成")[0]).toMatchObject({
      本池淨異動尾數: -20,
      去向與分配: "花蓮場",
      全單實收尾數: undefined,
    });
    expect(board.shipments[0].received).toBe(0);
  });

  it("僅匯出選定池期月結，不混入之後的清池或其他池期，零實收保留說明且不推算為減損", async () => {
    const { api, detail, pages, board } = fixture();
    detail.cycles = [{ ...cycle, closedAt: "2026-03-02T09:00:00+08:00", reason: "下月清池" }];
    pages[0].items = [
      event("send", "move", { move: { reason: "send", count: 20, basis: "counted" } }),
    ];
    board.shipments = [
      {
        id: "send",
        batchId: "batch",
        source: "annan",
        target: "hualien",
        pond: "LR1",
        sent: 20,
        received: 0,
        at,
        arrivedAt: "2026-02-28T09:00:00+08:00",
        sex: "mixed",
        sender: "測試",
        basis: "counted",
        explanation: "待查",
        receipt: {
          shipmentId: "send",
          basis: "counted",
          received: 0,
          explanation: "待查",
          destinations: [],
        },
      },
    ];
    const report = await loadReport(api, pond, cycle.id, month, false);
    expect(report.monthClose?.rows).toHaveLength(1);
    expect(report.period.closedAt).toBeUndefined();
    expect(report.period.reason).toBeUndefined();
    expect(report.batches.map((b) => b.id)).toEqual(["batch"]);
    const sheets = reportSheets(report);
    expect(records(sheets, "本池月結")).toMatchObject([
      { 月初尾數: 100, 跨場寄出: 20, 期末帳列尾數: 80, 截止池況: "養殖中" },
    ]);
    expect(records(sheets, "群體流向與收成")).toMatchObject([
      {
        本池扣帳尾數: 20,
        全單實收尾數: 0,
        差額說明: "待查",
        去向與分配: "花蓮場",
        "交接差額（實收減送出）": -20,
      },
    ]);
  });

  it("偵測匯出期間的異動，阻止跨版本拼接", async () => {
    const { api, board, pages, onPage } = fixture();
    pages[0].next = "more";
    pages.push({ items: [] });
    onPage(() => {
      board.revision++;
    });
    await expect(loadReport(api, pond, cycle.id, month, false)).rejects.toThrow(/匯出期間有新作業/);
  });
  it("拒絕重複分頁、錯誤池期或空白選取", async () => {
    const { api, detail, pages, calls } = fixture();
    await expect(loadReport(api, pond, "", month, false)).rejects.toThrow(/選擇養殖期/);
    expect(calls).toHaveLength(0);
    const duplicate = event("same", "journal", {
      observation: { journal: { kind: "monthly", text: "月記" } },
    });
    pages.splice(0, 1, { items: [duplicate], next: "cursor" }, { items: [duplicate] });
    await expect(loadReport(api, pond, cycle.id, month, false)).rejects.toThrow(/停止下載/);
    pages.push({ items: [] });
    detail.current = "other";
    await expect(loadReport(api, pond, cycle.id, month, false)).rejects.toThrow(/池期或月份/);
  });
  it("切換授權或離開頁面時終止後續分頁及下載", async () => {
    const { api, pages, calls, onPage } = fixture();
    pages[0].next = "more";
    onPage(() => api.setToken("new-session"));
    await expect(loadReport(api, pond, cycle.id, month, false)).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(calls.filter((u) => u.pathname.endsWith("/events"))).toHaveLength(1);
    const cancel = new AbortController();
    const saving = saveWorkbook("測試", [{ name: "測試", rows: [["停止"]] }], cancel.signal);
    cancel.abort();
    await expect(saving).rejects.toMatchObject({ name: "AbortError" });
    await expect(
      loadReport(api, pond, cycle.id, month, false, cancel.signal),
    ).rejects.toMatchObject({ name: "AbortError" });
  });
});
