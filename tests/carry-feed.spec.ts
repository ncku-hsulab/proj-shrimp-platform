import { expect, test, type APIRequestContext } from "@playwright/test";
import { enter } from "./location";

const day = (offset: number) =>
  new Date(Date.now() + 8 * 3600_000 + offset * 86400_000).toISOString().slice(0, 10);

async function feed(
  request: APIRequestContext,
  site: string,
  code: string,
  at: string,
  data: object,
) {
  const board = await (await request.get("/api/v1/board")).json();
  const pond = board.ponds.find(
    (p: { site: string; code: string }) => p.site === site && p.code === code,
  );
  const response = await request.post("/api/v1/feed", {
    data: {
      entry: {
        id: crypto.randomUUID(),
        site,
        pond: code,
        cycleId: pond.cycleId,
        version: pond.version,
        at,
      },
      data,
    },
  });
  expect(response.ok(), await response.text()).toBeTruthy();
}

test("投餵可帶入前一天同餐，調整後才由操作者儲存", async ({ page, request }) => {
  for (const [meal, offered] of [
    [1, 111],
    [2, 222],
  ])
    await feed(request, "annan", "LR3", day(-1) + "T0" + (6 + meal) + ":00:00+08:00", {
      mode: "meal",
      day: day(-1),
      meal,
      lines: [{ code: "育成 2 號", unit: "g", offered }],
    });
  const writes: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST") writes.push(r.url());
  });
  await page.goto("/tasks/nursery/feed");
  await page.locator('[data-pond="LR3"]').first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /帶入 .*第 1 餐/ }).click();
  const offered = dialog.locator('input[name="offered"]');
  await expect(offered).toHaveValue("111");
  expect(writes).toEqual([]);
  await offered.fill("115");
  await dialog.getByRole("button", { name: "儲存紀錄" }).click();
  await expect(dialog).toHaveCount(0);
  expect(writes).toHaveLength(1);
  await page.locator('[data-pond="LR3"]').first().click();
  await expect(dialog.getByRole("button", { name: /第 2 餐/ })).toContainText("222 g");
});

test("花蓮批次表整場帶入前一天，已填的池不覆蓋", async ({ page, request }) => {
  const board = await (await request.get("/api/v1/board")).json();
  const ponds = board.ponds.filter(
    (p: { site: string; status: string; todayFeeds: number }) =>
      p.site === "hualien" && p.status === "active" && !p.todayFeeds,
  );
  const existing = await (await request.get("/api/v1/rounds/hualien?date=" + day(-1))).json();
  const free = ponds
    .map((p: { code: string }) => p.code)
    .filter(
      (code: string) =>
        !existing.rows
          .find((r: { pond: string }) => r.pond === code)
          ?.entries.some((e: { kind: string }) => e.kind === "feed"),
    )
    .slice(0, 2);
  expect(free).toHaveLength(2);
  for (const code of free)
    await feed(request, "hualien", code, day(-1) + "T09:00:00+08:00", {
      mode: "daily",
      lines: [{ code: "育成 2 號", unit: "kg", offered: 1.5 }],
    });
  await page.goto("/");
  await enter(page, "work", "花蓮場");
  await page.locator("#station-tasks").getByRole("link", { name: "投料量登記" }).click();
  await page.getByRole("button", { name: "批次登記" }).click();
  const dialog = page.getByRole("dialog");
  const amount = (code: string) => dialog.getByLabel(code + " 實投量", { exact: true });
  await amount(free[0]).fill("7");
  await dialog.getByRole("button", { name: /帶入 .*餵量/ }).click();
  await expect(amount(free[1])).toHaveValue("1500");
  await expect(amount(free[0])).toHaveValue("7");
  await expect(dialog.getByText(/已帶入 \d+ 池/)).toBeVisible();
});
