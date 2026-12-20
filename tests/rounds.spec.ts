import { randomUUID } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";
import type { Board, Pond, RoundReferences } from "../apps/dashboard/src/api/types";

const button = (root: Page | Locator, name: string) =>
  root.getByRole("button", { name, exact: true });
const dialog = (page: Page) => page.getByRole("dialog").last();

async function openHualien(page: Page) {
  await page.goto("/dashboard");
  await button(page, "安南試驗場").click();
  await dialog(page)
    .getByRole("button", { name: /花蓮場/ })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await button(page, "批次巡池").click();
  return dialog(page);
}

async function board(page: Page): Promise<Board> {
  const response = await page.request.get("/api/v1/board");
  expect(response.ok()).toBeTruthy();
  return response.json();
}

async function references(page: Page, date: string): Promise<RoundReferences> {
  const response = await page.request.get("/api/v1/rounds/hualien", { params: { date } });
  expect(response.ok()).toBeTruthy();
  return response.json();
}

function entry(p: Pond, at: string) {
  return {
    id: randomUUID(),
    site: p.site,
    pond: p.code,
    version: p.version,
    cycleId: p.cycleId,
    at,
  };
}

test("花蓮巡池先更正水質原單，同類另測必須再次確認", async ({ page }) => {
  const data = await board(page);
  const date = data.now.slice(0, 10);
  const pond = data.ponds.find((p) => p.site === "hualien" && p.code === "12A-1")!;
  const initial = await page.request.post("/api/v1/water", {
    data: { entry: entry(pond, data.now), data: { kind: "monthly", ph: 6.85 } },
  });
  expect(initial.ok()).toBeTruthy();
  const dlg = await openHualien(page);
  const category = dlg.getByRole("combobox", { name: "量測類別" });
  const original = button(dlg, "12A-1 已登同類 1 筆，查閱原單");
  await category.selectOption("monthly");
  await original.click();
  await expect(dlg.locator(".rounds-originals")).toContainText("月檢");
  await button(dlg, "檢視與更正").click();
  await button(dlg, "更正紀錄").click();
  const ph = dlg.locator('[name="ph"]');
  await expect(ph).toHaveValue("6.85");
  await ph.fill("7.05");
  await dlg.getByLabel("更正原因").fill("核對現場抄表 E2E");
  await button(dlg, "儲存更正").click();
  await expect(dlg).toHaveCount(0);
  await button(page, "批次巡池").click();
  await category.selectOption("monthly");
  await expect(original).toBeVisible();
  await dlg.getByLabel("12A-1 pH", { exact: true }).fill("7.1");
  await button(dlg, "核對 1 池").click();
  const submit = button(dlg, "確認送出");
  await expect(submit).toBeDisabled();
  await dlg.getByRole("checkbox", { name: /12A-1 另記一筆月檢/ }).check();
  await submit.click();
  await expect(dlg).toHaveCount(0);
  const after = await references(page, date);
  const entries = after.rows.find((r) => r.pond === pond.code)!.entries;
  expect(
    entries
      .flatMap((e) => {
        const w = e.data.observation?.water;
        return w?.kind === "monthly" ? [w.ph] : [];
      })
      .sort((a, b) => (a ?? 0) - (b ?? 0)),
  ).toEqual([7.05, 7.1]);
  expect(await page.pageErrors()).toEqual([]);
});

test("花蓮同日切換水質與日料共用查詢，沿用秤重料號時不動手填值", async ({ page }) => {
  const data = await board(page);
  const date = data.now.slice(0, 10);
  const refs = await references(page, date);
  const options = data.ponds
    .filter((p) => p.site === "hualien" && p.status === "active" && p.todayFeeds === 0)
    .map((p) => ({ pond: p, row: refs.rows.find((r) => r.pond === p.code)! }))
    .filter((x) => !x.row.mixedCodes);
  const { pond, row } = options.find((x) => x.row.feedCode) ?? options[0];
  // Around midnight and the first day of a month all seeded samples may be from last month.
  const code = row.feedCode ?? "試驗 1 號";
  if (!row.feedCode) {
    const sample = await page.request.post("/api/v1/sample", {
      data: {
        entry: entry(pond, data.now),
        data: { sampleCount: 10, totalWeightG: 100, feedCode: code },
      },
    });
    expect(sample.ok()).toBeTruthy();
  }
  let calls = 0;
  page.on("request", (req) => {
    if (new URL(req.url()).pathname === "/api/v1/rounds/hualien") calls++;
  });
  const dlg = await openHualien(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await button(dlg, "每日投餵").click();
  const adopt = dlg.getByRole("button", { name: new RegExp("^" + pond.code + " 沿用 ") });
  const offered = dlg.getByLabel(pond.code + " 實投量", { exact: true });
  const feedCode = dlg.getByLabel(pond.code + " 料號", { exact: true });
  await expect(adopt).toContainText(code);
  await expect(feedCode).toHaveValue("");
  await expect(offered).toHaveValue("");
  await offered.fill("0");
  await adopt.press("Enter");
  await expect(feedCode).toHaveValue(code);
  await expect(offered).toHaveValue("0");
  await feedCode.fill("手填 5 號");
  await expect(adopt).toHaveCount(0);
  await button(dlg, "水質").click();
  await dlg.getByRole("button", { name: /每日投餵/ }).click();
  await expect(feedCode).toHaveValue("手填 5 號");
  await expect(offered).toHaveValue("0");
  expect(calls).toBe(1);
  expect(await page.pageErrors()).toEqual([]);
});
