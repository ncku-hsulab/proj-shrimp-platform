import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createApi } from "@/api/client";
import { createServices } from "@/api/queries";
import type { Board, Event, Pond, RoundReference, RoundReferences } from "@/api/types";
import { editCell, feedCells, groups, reviewRound, type Draft, type Mode } from "./draft";
import { ExistingEntries } from "./ExistingEntries";
import { RoundGrid } from "./RoundGrid";
import { RoundReview } from "./RoundReview";
import {
  applySampleCode,
  carryPreviousDay,
  changeDate,
  matchReferences,
  reviewForDay,
  siteVersions,
} from "./references";

const pond: Pond = {
  site: "hualien",
  code: "T01",
  zone: "合成區",
  status: "active",
  cycleId: "c1",
  version: 6,
  openedAt: "2028-02-01T08:00:00+08:00",
  holdings: [],
  tagged: 0,
  attention: false,
  hasWeight: true,
  otherUnits: false,
  todayFeeds: 0,
  todayGrams: 0,
};
const site = "hualien";
const date = "2028-02-29";
const now = "2028-03-02T07:00";
const board: Board = {
  now: now + ":00+08:00",
  revision: 6,
  ponds: [pond],
  batches: [],
  shipments: [],
};
const blank: Draft = { when: date + "T12:00", rows: {}, kind: "routine" };
const sample = { code: "育成 3 號", at: "2028-02-24T11:00:00+08:00" };
const at = date + "T09:00:00+08:00";
const original: Event = {
  site,
  pond: pond.code,
  id: "a",
  cycleId: pond.cycleId,
  actor: "值班員",
  source: "manual",
  at,
  recorded: at,
  kind: "water",
  summary: "總氨氮 0 ppm",
  data: { observation: { water: { kind: "routine", tan: 0 } } },
};
const sensor: Event = {
  ...original,
  id: "s",
  source: "sensor",
  summary: "水質量測",
  data: { observation: { water: { kind: "routine", phMin: 7, phMax: 8.5, calcium: 0 } } },
};
const retest: Event = {
  ...original,
  id: "r",
  data: { observation: { water: { kind: "retest", ph: 8 } } },
};
const daily: Event = {
  ...original,
  id: "f",
  kind: "feed",
  summary: "停餌",
  data: { observation: { feed: { mode: "daily", stopped: true } } },
};
function snapshot(row: Partial<RoundReference> = {}): RoundReferences {
  return {
    site,
    date,
    rows: [
      {
        pond: pond.code,
        cycleId: "c1",
        version: pond.version,
        entries: [original, sensor, retest],
        olderSensors: { routine: 2 },
        mixedCodes: false,
        feedCode: sample.code,
        sampleAt: sample.at,
        ...row,
      },
    ],
  };
}
const match = (mode: Mode, data = snapshot()) =>
  matchReferences(board, site, date, mode, "routine", data);
const grid = (mode: Mode, draft = blank, data = snapshot()) =>
  renderToStaticMarkup(
    <RoundGrid
      columns={mode === "water" ? groups.hualien[0] : feedCells}
      mode={mode}
      draft={draft}
      boardTime={board.now}
      ponds={[pond]}
      references={match(mode, data).byPond}
      clear={() => {}}
      edit={() => {}}
      adopt={() => {}}
      inspect={() => {}}
    />,
  );

describe("同日同池原單", () => {
  it("只列當日同類，計入較早感測筆數，人工原單可更正，感測僅供查看", () => {
    const row = match("water").byPond.get(pond.code)!;
    expect(row.count).toBe(4);
    expect(row.entries).toEqual([original, sensor]);
    expect(row.sample).toBeUndefined();
    expect(grid("water")).toContain("T01 已登同類 4 筆，查閱原單");
    const details = renderToStaticMarkup(<ExistingEntries existing={row} inspect={() => {}} />);
    expect(details).toContain("09:00");
    expect(details).toContain("總氨氮 0 ppm");
    expect(details).toContain("pH 上限 8.5");
    expect(details).toContain("鈣離子 0 mg/L");
    expect(details.match(/檢視與更正/g)).toHaveLength(1);
    expect(details).toContain("檢視感測紀錄");
    expect(details).toContain("另有 2 筆");
    expect(
      matchReferences(board, site, date, "water", "retest", snapshot()).byPond.get(pond.code)
        ?.entries,
    ).toEqual([retest]);
    expect(
      matchReferences(board, site, date, "water", "monthly", snapshot()).byPond.get(pond.code)
        ?.count,
    ).toBe(0);
  });
  it("場別、日期、池期或版本不符時，不沿用原單與料號", () => {
    for (const other of [
      { ...snapshot(), site: "annan" as const },
      { ...snapshot(), date: "2028-03-01" },
      snapshot({ cycleId: "c0" }),
      snapshot({ version: 2 }),
      { ...snapshot(), rows: [] },
    ]) {
      const result = match("feed", other);
      expect(result.stale).toBe(true);
      expect(result.byPond.size).toBe(0);
    }
  });
  it("補登過去日期也阻擋重複日料，並保留查單入口", () => {
    const existing = snapshot({ entries: [daily, original] });
    const { byPond, dailyEntries } = match("feed", existing);
    expect(byPond.get(pond.code)).toMatchObject({ entries: [daily], count: 1, sample: undefined });
    const draft = editCell(blank, pond, "stopped", "yes");
    const review = reviewRound(board, site, "feed", draft, now, dailyEntries);
    expect(review.items).toEqual([]);
    expect(review.rows[0].locked).toBe(true);
    expect(review.rows[0].problem?.error).toContain("已登記");
    expect(grid("feed", blank, existing)).toContain("T01 當日已登記，查閱原單");
  });
});

describe("巡池核對", () => {
  it("每池分開確認已登記的同類量測，較早的感測資料也要核對", () => {
    const other = { ...pond, code: "T02", cycleId: "c2" };
    const pair = { ...board, ponds: [pond, other] };
    const data = snapshot();
    data.rows.push({
      ...data.rows[0],
      pond: other.code,
      cycleId: other.cycleId,
      entries: [],
      olderSensors: { routine: 1 },
    });
    const draft = editCell(editCell(blank, pond, "tan", "0"), other, "ph", "7");
    const references = matchReferences(pair, site, date, "water", draft.kind, data);
    const check = (confirmed: Record<string, boolean>) =>
      reviewForDay({ board: pair, site, mode: "water", draft, references, confirmed, now });
    const partial = check({ T01: true });
    expect(partial.rows.map((row) => row.repeatConfirmed)).toEqual([true, false]);
    expect(partial.unconfirmed).toBe(true);
    const complete = check({ T01: true, T02: true });
    expect(complete.unconfirmed).toBe(false);
    expect(complete.items.map((item) => item.water)).toEqual([
      { kind: "routine", tan: 0 },
      { kind: "routine", ph: 7 },
    ]);
    expect(partial.rows[1].repeatConfirmed).toBe(false);
  });

  it("送出時保留核對值，暫停修改與查單，寫入失敗仍能回改", () => {
    const draft = editCell(blank, pond, "temperature", "27.5");
    const review = reviewForDay({
      board,
      site,
      mode: "water",
      draft,
      now,
      references: match("water"),
      confirmed: { T01: true },
    });
    const render = (pending: boolean) =>
      renderToStaticMarkup(
        <RoundReview
          review={review}
          pending={pending}
          problem={pending ? "" : "請再次核對"}
          referenceStatus={null}
          confirm={() => {}}
          inspect={() => {}}
          edit={() => {}}
          remove={() => {}}
        />,
      );
    const saving = render(true);
    expect(saving).toContain("水溫 27.5 °C");
    expect(saving).not.toContain("核對原單");
    expect(saving).not.toContain("另記一筆");
    expect(saving).toMatch(/<button[^>]*aria-label="修改 T01"[^>]*disabled/);
    const retry = render(false);
    expect(retry).toContain("請再次核對");
    expect(retry).toContain("核對原單");
    expect(retry).toContain("T01 另記一筆例行量測");
    expect(retry).toContain('aria-label="修改 T01"');
  });
});

describe("秤重料號只供選用", () => {
  it("明示來源與日期，未按沿用時保持空白，沿用也不代填實投量", () => {
    expect(match("feed").byPond.get(pond.code)?.sample).toEqual(sample);
    const markup = grid("feed");
    expect(markup).toContain('aria-label="T01 沿用 育成 3 號 · 02/24 秤重料號"');
    expect(markup).not.toContain('value="育成 3 號"');
    const draft = applySampleCode(blank, pond, sample);
    expect(draft.rows[pond.code].values).toEqual({ code: sample.code });
    expect(reviewRound(board, site, "feed", draft, now).items).toEqual([]);
    expect(grid("feed", draft)).toContain("沿用 02/24 秤重料號");
    const withZero = applySampleCode(editCell(blank, pond, "offered", "0"), pond, sample);
    expect(reviewRound(board, site, "feed", withZero, now).items[0].feed?.lines?.[0]).toEqual({
      code: sample.code,
      unit: "g",
      offered: 0,
    });
    expect(blank.rows).toEqual({});
  });
  it("手填、停餌、跨月、未發生的秤重、非現行池期或混料不套用", () => {
    const manual = editCell(blank, pond, "code", "手填");
    const stopped = editCell(blank, pond, "stopped", "yes");
    for (const draft of [manual, stopped]) {
      expect(applySampleCode(draft, pond, sample)).toBe(draft);
      expect(grid("feed", draft)).not.toContain("沿用");
    }
    for (const at of ["2028-01-31T12:30:00+08:00", "2028-02-28T12:30:00+08:00"]) {
      const earlier = changeDate(blank, "2028-02-27T23:59");
      expect(applySampleCode(earlier, pond, { code: "其他", at })).toBe(earlier);
    }
    const old = editCell(blank, pond, "offered", "40");
    expect(applySampleCode(old, { ...pond, cycleId: "c2" }, sample)).toBe(old);
    expect(applySampleCode(blank, { ...pond, status: "holding" }, sample)).toBe(blank);
    const mixed = grid("feed", blank, snapshot({ mixedCodes: true }));
    expect(mixed).toContain("本月多種料號");
    expect(mixed).not.toContain("沿用");
  });
  it("換日僅清除沿用資料，保留手填內容、零值與原草稿", () => {
    const adopted = applySampleCode(blank, pond, sample);
    const edited = editCell(adopted, pond, "offered", "0");
    expect(changeDate(edited, date + "T11:30").rows).toBe(edited.rows);
    expect(changeDate(adopted, now).rows).toEqual({});
    expect(changeDate(edited, now).rows[pond.code].values).toEqual({ offered: "0" });
    expect(adopted.rows[pond.code].values).toEqual({ code: sample.code });
    const manual = editCell(edited, pond, "code", "已核對");
    expect(changeDate(manual, now).rows[pond.code].values).toEqual({
      code: "已核對",
      offered: "0",
    });
    expect(manual.rows[pond.code].sampleAt).toBeUndefined();
  });
});

it("水質、日料共用一個場別與作業日查詢，僅本場狀態或日期變更重取", async () => {
  const urls: URL[] = [];
  const api = createApi({
    baseUrl: "http://test.local",
    fetch: async (input, init) => {
      const req = input instanceof Request ? input : new Request(input, init);
      urls.push(new URL(req.url));
      return Response.json(snapshot());
    },
  });
  const { queries, client } = createServices(api);
  const load = (source: Board, day = date) =>
    client.fetchQuery(queries.roundReferences(site, day, siteVersions(source, site)));
  try {
    await Promise.all([load(board), load(board)]);
    await load({ ...board, ponds: [pond, { ...pond, site: "annan", code: "LR2", version: 88 }] });
    expect(urls).toHaveLength(1);
    expect(urls[0].pathname).toBe("/api/v1/rounds/hualien");
    expect(urls[0].searchParams.get("date")).toBe(date);
    await load({ ...board, ponds: [{ ...pond, version: 7 }] });
    await load(board, "2028-03-01");
    expect(urls).toHaveLength(3);
  } finally {
    client.clear();
  }
});

describe("帶入前一天餵量", () => {
  const fed = (lines: object[], extra = {}): RoundReferences => ({
    site,
    date: "2028-02-28",
    rows: [
      {
        pond: pond.code,
        cycleId: "c1",
        version: 6,
        mixedCodes: false,
        entries: [
          { ...original, kind: "feed", data: { observation: { feed: { mode: "daily", lines } } } },
        ] as Event[],
        ...extra,
      },
    ],
  });
  const line = { code: "A", unit: "kg", offered: 1.2 };
  const run = (prev: RoundReferences, draft = blank, taken = new Set<string>()) =>
    carryPreviousDay(draft, [pond], prev, taken, (code) => code === "A");
  it("公斤換成克並保留可編輯的草稿", () => {
    const { draft, filled } = run(fed([line]));
    expect(filled).toBe(1);
    expect(draft.rows.T01.values).toEqual({ code: "A", offered: "1200" });
  });
  it("不覆蓋已填、已登記、混料、停用品項、其他池期", () => {
    const typed = editCell(blank, pond, "offered", "5");
    expect(run(fed([line]), typed).draft).toBe(typed);
    expect(run(fed([line]), blank, new Set(["T01"])).filled).toBe(0);
    expect(run(fed([line, line])).filled).toBe(0);
    expect(run(fed([{ ...line, code: "停用" }])).filled).toBe(0);
    expect(run(fed([line], { cycleId: "old" })).filled).toBe(0);
  });
});
