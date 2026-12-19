import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import type { Board } from "../apps/dashboard/src/api/types";

test("其他值班員更新水質時，背景同步只重讀受影響的池況", async ({ page, request }) => {
  const details: string[] = [];
  page.on("request", (req) => {
    const path = new URL(req.url()).pathname;
    if (path.startsWith("/api/v1/ponds/")) details.push(path);
  });
  await page.clock.install({ time: new Date() });
  await page.goto("/");
  await expect(page.locator(".trend-value")).toBeVisible();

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
  async function poll() {
    const next = page.waitForResponse((res) => res.url().endsWith("/api/v1/board"));
    await page.clock.fastForward(181_000);
    await (await next).finished();
    await expect(page.locator(".sync-key .spin")).toHaveCount(0);
  }

  await recordElsewhere("NR2-4", 26.18);
  await poll();
  expect(details).toHaveLength(2);
  const reading = page.locator(".readings strong").first();
  const temperature = (await reading.innerText()) === "23.58" ? 24.81 : 23.58;
  await recordElsewhere("NR2-3", temperature);
  await poll();
  await expect(reading).toHaveText(String(temperature));
  await expect(page.locator(".last-color")).toContainText("淺褐");
  await poll();
  expect(details).toEqual(Array(3).fill("/api/v1/ponds/annan/NR2-3"));
  expect(await page.pageErrors()).toEqual([]);
});
