import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import type { Board } from "../apps/dashboard/src/api/types";

test("同一條連線只重讀受影響的池況，離線回來補上錯過的異動", async ({ page, request, context }) => {
  const details: string[] = [];
  let boards = 0,
    streams = 0;
  page.on("request", (req) => {
    const path = new URL(req.url()).pathname;
    if (path.startsWith("/api/v1/ponds/")) details.push(path);
    if (path === "/api/v1/board") boards++;
    if (path === "/api/v1/changes") streams++;
  });
  const opening = page.waitForResponse((r) => r.url().endsWith("/api/v1/changes"));
  await page.goto("/dashboard");
  expect((await opening).headers()["content-type"]).toContain("text/event-stream");
  await expect(page.locator(".trend-value")).toBeVisible();
  await page.getByRole("link", { name: "作業紀錄", exact: true }).click();
  await expect(page.locator(".log-row").first()).toBeVisible();
  await page.getByRole("link", { name: "場域總覽", exact: true }).click();
  await expect(page.locator(".trend-value")).toBeVisible();
  expect([boards, streams, details.length]).toEqual([1, 1, 1]);

  // A local save already requests this detail alongside the board.
  await page.getByRole("button", { name: "測水質", exact: true }).click();
  const editor = page.getByRole("dialog").last();
  await editor.locator('[name="temperature"]').fill("26.91");
  await editor.getByRole("button", { name: "儲存紀錄", exact: true }).click();
  await expect(editor).toHaveCount(0);
  expect(details).toHaveLength(2);

  async function recordElsewhere(code: string, temperature: number) {
    const snapshot: Board = await (await request.get("/api/v1/board")).json();
    const pond = snapshot.ponds.find((p) => p.code === code && p.site === "annan")!;
    const response = await request.post("/api/v1/water", {
      data: {
        entry: {
          id: randomUUID(),
          site: pond.site,
          pond: code,
          at: snapshot.now,
          cycleId: pond.cycleId,
          version: pond.version,
        },
        data: { kind: "routine", temperature, color: "淺褐" },
      },
    });
    expect(response.ok()).toBe(true);
  }
  const next = page.waitForResponse((res) => res.url().endsWith("/api/v1/board"), {
    timeout: 5000,
  });
  await recordElsewhere("NR2-4", 26.18);
  await (await next).finished();
  expect(details).toHaveLength(2);
  const reading = page.locator(".readings strong").first();
  const temperature = (await reading.innerText()) === "23.58" ? 24.81 : 23.58;
  await recordElsewhere("NR2-3", temperature);
  await expect(reading).toHaveText(String(temperature));
  await expect(page.locator(".last-color")).toContainText("淺褐");
  expect(details).toEqual(Array(3).fill("/api/v1/ponds/annan/NR2-3"));
  expect([boards, streams]).toEqual([4, 1]);
  await context.setOffline(true);
  await expect(page.locator(".offline")).toBeVisible();
  await recordElsewhere("NR2-3", 25.91);
  await expect(reading).toHaveText(String(temperature));
  await context.setOffline(false);
  await expect(reading).toHaveText("25.91");
  expect([boards, streams, details.length]).toEqual([5, 2, 4]);
  expect(await page.pageErrors()).toEqual([]);
});

test("交班新增會立即顯示另一位同仁的工作，保留訂閱和池況快取", async ({ page, request }) => {
  const paths: string[] = [];
  page.on("request", (req) => {
    if (req.method() === "GET") paths.push(new URL(req.url()).pathname);
  });
  await page.goto("/logbook");
  await expect(page.locator("button.work-row").first()).toBeVisible();
  await page.getByRole("button", { name: "新增場務", exact: true }).click();
  const dialog = page.getByRole("dialog").last();
  const own = "冷藏設備巡檢";
  await dialog.getByLabel("主旨").fill(own);
  await dialog.getByLabel("工作內容").fill("合成測試，記錄今日運轉情形");
  await dialog.getByRole("button", { name: "登記場務", exact: true }).click();
  await expect(page.locator("button.work-row").filter({ hasText: own })).toBeVisible();
  const remote = "下班前核對庫存";
  const saved = await request.post("/api/v1/work", {
    data: {
      id: randomUUID(),
      site: "annan",
      kind: "handover",
      at: new Date().toISOString(),
      title: remote,
      detail: "清點物料後回覆",
      done: false,
    },
  });
  expect(saved.ok()).toBe(true);
  await expect(page.locator("button.work-row").filter({ hasText: remote })).toBeVisible();
  expect(paths.filter((path) => path === "/api/v1/logbook/annan")).toHaveLength(3);
  expect(paths.filter((path) => path === "/api/v1/board")).toHaveLength(1);
  expect(paths.filter((path) => path === "/api/v1/changes")).toHaveLength(1);
  expect(await page.pageErrors()).toEqual([]);
});
