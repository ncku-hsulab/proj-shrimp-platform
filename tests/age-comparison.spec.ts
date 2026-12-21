import { expect, test } from "@playwright/test";
test("不同首測日以日齡對齊，跨家系只列同日齡同性別實測", async ({ page }) => {
  await page.route("**/api/v1/analysis/*", async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    const row = { mother: "M", source: "", genes: "", pond: "P" };
    data.lineages = [
      {
        ...row,
        id: "1",
        family: "F",
        name: "A_20240101",
        points: [
          { day: "2024-01-02", grams: 3 },
          { day: "2024-01-11", grams: 8 },
        ],
      },
      {
        ...row,
        id: "2",
        family: "F",
        name: "B_20240201",
        points: [{ day: "2024-02-11", grams: 12 }],
      },
      {
        ...row,
        id: "3",
        family: "G",
        name: "C_20240401",
        points: [
          { day: "2024-04-11", grams: 15 },
          { day: "2024-04-11", grams: 21, sex: "female" },
        ],
      },
      { ...row, id: "4", family: "G", name: "D", points: [{ day: "2024-04-11", grams: 100 }] },
    ];
    await route.fulfill({ response, json: data });
  });
  await page.goto("/analysis");
  const panel = page.locator(".lineage-chart");
  await panel.getByRole("button", { name: "分批比較" }).click();
  await expect(panel.getByRole("button", { name: "蝦齡對齊" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const x = () =>
    panel
      .locator(".batch-compare button")
      .evaluateAll((rows) =>
        rows.map((row) => row.querySelector("circle:last-child")?.getAttribute("cx")),
      );
  expect(await x()).toEqual(["256", "256"]);
  await panel.getByRole("button", { name: "日期排列" }).click();
  await expect.poll(x).not.toEqual(["256", "256"]);
  await panel.getByRole("button", { name: "同齡家系" }).click();
  await expect(panel.getByRole("combobox", { name: "實測蝦齡" })).toContainText("10 日齡");
  await expect(panel.locator(".age-row strong")).toHaveText(["15.00", "10.00"]);
  const row = panel.locator(".age-row").first();
  expect((await row.boundingBox())!.width).toBeGreaterThan(
    (await panel.boundingBox())!.width * 0.8,
  );
  const label = await row.locator("b").boundingBox();
  const heading = await panel.locator(".age-head span").first().boundingBox();
  expect(Math.abs(label!.x - heading!.x)).toBeLessThan(1);
  await panel.locator(".age-row").last().click();
  await expect(panel.locator(".age-source")).toHaveCount(2);
  await panel.getByRole("button", { name: "母蝦", exact: true }).click();
  await expect(panel.locator(".age-row strong")).toHaveText(["21.00"]);
  await expect(panel.locator(".age-context")).toContainText("無法比較");
  for (const width of [961, 390, 320]) {
    await page.setViewportSize({ width, height: 700 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
      .toBe(0);
  }
});
