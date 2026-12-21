import { expect, test } from "@playwright/test";

test("回看分開呈現本池量測與當日全場原表分類，日末可跳轉", async ({ page }) => {
  await page.route("**/api/v1/session", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), archive: true } });
  });
  await page.route("**/api/v1/history/**", async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    data.archive = data.ponds.map(({ code }: { code: string }) => ({
      pond: code,
      days: [{ day: "2022-02-01", count: 2 }],
      readings: [
        { at: "2022-02-01T02:00:00+08:00", temperature: 20 },
        { at: "2022-02-01T03:00:00+08:00", temperature: 21 },
      ],
    }));
    data.archiveKinds = [{ kind: "原表餌料", count: 3 }];
    await route.fulfill({ response, json: data });
  });
  await page.goto("/history");
  const panel = page.locator(".at-time");
  await expect(panel.locator(".archive-readings .trend-plot")).toBeVisible();
  await expect(panel.getByRole("link", { name: /原表餌料.*3 筆/ })).toBeVisible();
  await expect(panel).toContainText("當日沒有對應");
  for (const width of [961, 1352]) {
    await page.setViewportSize({ width, height: 710 });
    const picker = await page.locator(".time-selector").boundingBox();
    const modes = await page.locator(".field-head .segments").boundingBox();
    expect(picker!.x + picker!.width).toBeLessThanOrEqual(modes!.x);
    expect(Math.abs(picker!.y - modes!.y)).toBeLessThan(8);
  }
  await panel.getByRole("button", { name: "回看 2022-02-01 日末池況" }).click();
  await expect(page.locator(".moment-button time")).toHaveText("2022-02-01 23:59:59");
  await expect(panel.getByRole("link", { name: "本池當日 2 筆" })).toBeVisible();
});
