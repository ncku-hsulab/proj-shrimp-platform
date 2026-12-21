import { expect, test } from "@playwright/test";

test("家系跨批不連線，單選保留色彩與記號，缺少同批對應時可手選花蓮批次", async ({ page }) => {
  let requests = 0;
  await page.route("**/api/v1/analysis/*", async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    const east = route.request().url().endsWith("/hualien");
    if (east) requests++;
    const row = { family: "F", mother: "M", source: "", genes: "", pond: "P" };
    const point = (grams: number, sex: string) => ({ day: "2026-01-10", grams, sex });
    data.lineages = east
      ? [{ ...row, id: "east", name: "H1", points: [point(41, "female")] }]
      : [
          {
            ...row,
            id: "1",
            name: "A",
            points: [
              { ...point(5, "female"), day: "2025-12-10" },
              point(10, "female"),
              point(12, "male"),
            ],
          },
          { ...row, id: "2", name: "B", points: [point(22, "male")] },
          { ...row, id: "3", name: "A(花蓮)", points: [point(99, "female")] },
        ];
    await route.fulfill({ response, json: data });
  });
  await page.goto("/analysis");
  const panel = page.locator(".lineage-chart");
  await expect(panel.locator(".weight-keys dd")).toHaveText(["10.00 g／尾", "17.00 g／尾"]);
  await expect(panel.locator(".trend-plot")).toBeVisible();
  await expect(panel.locator(".trend-curve")).toHaveCount(0);
  expect(requests).toBe(0);
  const female = panel.getByRole("button", { name: "單獨顯示母蝦" });
  await female.click();
  await expect(panel.locator('.trend-plot g[stroke="var(--series-5)"] rect')).toHaveCount(2);
  await expect(panel.locator('.trend-plot g[stroke="var(--series-4)"]')).toHaveCount(0);
  await female.click();
  const toggle = panel.getByRole("switch", { name: "花蓮對照" });
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await toggle.click();
  await panel.getByRole("combobox", { name: "花蓮對照批次" }).click();
  await page.getByRole("option", { name: /花蓮場.*H1/ }).click();
  await expect(panel.locator(".trend-curve[stroke-dasharray]")).toHaveCount(1);
  await expect(panel.locator(".weight-keys")).toContainText("41.00");
  await toggle.click();
  await expect(panel.locator(".weight-keys dd")).toHaveCount(2);
  await panel.getByRole("button", { name: "分批比較" }).click();
  await expect(panel.locator(".batch-compare button")).toHaveCount(2);
  await panel.locator(".batch-compare button").filter({ hasText: "A" }).first().click();
  await expect(panel.locator("h2")).toContainText("批次");
  await expect(panel.locator(".trend-curve").first()).toBeVisible();
});

test("生日與均重說明、同批配對、依日期及性別切換疊圖", async ({ page }) => {
  await page.route("**/api/v1/analysis/*", async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    const row = {
      family: "F",
      mother: "M01",
      source: "",
      genes: "",
      pond: "P",
      name: "M01_20240101",
    };
    const points = [
      { day: "2024-04-02", grams: 6 },
      { day: "2024-05-01", grams: 12 },
    ];
    data.lineages = route.request().url().endsWith("/hualien")
      ? [{ ...row, id: "east", name: "H", mother: row.name, points }]
      : [
          { ...row, id: "a", points },
          {
            ...row,
            id: "b",
            name: "M02_20240501",
            points: points.map((p) => ({ ...p, day: p.day.replace("2024", "2025") })),
          },
        ];
    await route.fulfill({ response, json: data });
  });
  await page.goto("/analysis");
  const panel = page.locator(".lineage-chart");
  const list = page.locator(".lineage-list");
  await list.locator(".growth-readings").first().hover();
  await expect(page.getByRole("tooltip")).toContainText("12.00 g／尾");
  await list.getByRole("button", { name: "F 的批次" }).click();
  await expect(list).toContainText("出生 2024/01/01");
  await panel.getByRole("switch").click();
  await expect(panel.getByRole("combobox", { name: "花蓮對照批次" })).toContainText("推定");
  await expect(panel.locator(".trend-curve")).toHaveCount(2);
  await panel.getByRole("switch").click();
  await panel.getByRole("button", { name: "分批比較" }).click();
  await expect(panel.locator(".batch-compare button").first()).toContainText("M02");
  await panel.getByRole("button", { name: "疊圖" }).click();
  await expect(panel.locator(".trend-curve")).toHaveCount(2);
});
