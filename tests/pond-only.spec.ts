import { choose } from "./controls";
import { expect, test, type Page } from "@playwright/test";
import type { Board } from "../apps/dashboard/src/api/types";

async function pendingSite(page: Page) {
  await page.route("**/api/v1/session", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), archive: true } });
  });
  await page.route("**/api/v1/board", async (route) => {
    const response = await route.fetch();
    const board: Board = await response.json();
    for (const pond of board.ponds) {
      Object.assign(pond, {
        pendingInventory: true,
        status: "empty",
        cycleId: undefined,
        openedAt: undefined,
        holdings: [],
        tagged: 0,
      });
    }
    await route.fulfill({ response, json: board });
  });
}

test("待盤點池逐項開啟登記，保留原流程，不會跳進歷史原表", async ({ page }) => {
  await pendingSite(page);
  for (const [task, label] of [
    ["journal", "池誌與交班"],
    ["feed", "投餵紀錄"],
    ["additive", "添加劑用量"],
    ["check", "蝦苗鏡檢"],
    ["lab", "送檢紀錄"],
  ]) {
    const path = "/tasks/nursery/" + task;
    await page.goto(path);
    await page.locator('.assignment-pond [data-pond="LR1"]').click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText(label);
    await expect(dialog).toContainText("只記在 LR1");
    await expect(page).toHaveURL(path);
    await dialog.getByRole("button", { name: "取消", exact: true }).click();
  }
});

test("水質登記明確送出池位範圍，庫存作業仍要有在池批次", async ({ page }) => {
  await pendingSite(page);
  await page.route("**/api/v1/water", (route) =>
    route.fulfill({ json: { id: "water", summary: "水質", duplicate: false } }),
  );
  await page.goto("/tasks/nursery/water");
  await page.getByRole("button", { name: "清單", exact: true }).click();
  await page.locator('.assignment-pond [data-pond="LR1"]').click();
  const dialog = page.getByRole("dialog");
  await dialog.locator('[name="temperature"]').fill("27.4");
  const sent = page.waitForRequest("**/api/v1/water");
  await dialog.getByRole("button", { name: "儲存紀錄" }).click();
  const body = (await sent).postDataJSON();
  expect(body.entry).toMatchObject({ site: "annan", pond: "LR1", pondOnly: true });
  expect(body.entry.cycleId).toBeUndefined();
  expect(body.data.temperature).toBe(27.4);
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL("/tasks/nursery/water");
  await page.goto("/tasks/dispatch/move");
  await expect(page.getByText(/請先核對在池批次/)).toBeVisible();
  await expect(page.getByText("查歷史資料")).toHaveCount(0);
});

test("從待核報表帶入池號，確認前不寫入庫存", async ({ page }) => {
  await pendingSite(page);
  let writes = 0;
  page.on("request", (req) => {
    if (req.url().endsWith("/stock")) writes++;
  });
  await page.goto("/reports");
  await choose(page.getByRole("combobox", { name: "池缸", exact: true }), "NR1-4");
  await page.getByRole("button", { name: "前往建立池期" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("NR1-4 · 在養狀況待核對");
  await dialog.getByRole("button", { name: "填寫 NR1-4 放養紀錄" }).click();
  await expect(dialog.locator('[name="name"]')).toBeVisible();
  await expect(dialog).toContainText("儲存後自動建立池期");
  expect(writes).toBe(0);
});

test("空品項庫能從育苗原表選名建檔，確認單位後只帶入品項", async ({ page }) => {
  await pendingSite(page);
  let record: unknown;
  await page.route("**/api/v1/materials/annan*", (route) =>
    route.fulfill({ json: { items: record ? [record] : [] } }),
  );
  await page.route("**/api/v1/materials", (route) => {
    record = {
      item: { ...route.request().postDataJSON().item, version: 1 },
      actor: "test",
      at: new Date().toISOString(),
    };
    return route.fulfill({ json: record });
  });
  await page.route("**/api/v1/archive/annan*", (route) =>
    route.fulfill({
      json: {
        items: [
          {
            fields: {
              "09:00 餌料": "藻",
              "09:00 數量（原表）": "1000",
              "10:00 餌料": "TEST-A",
              "10:00 數量（原表）": "2ppm",
            },
          },
        ],
      },
    }),
  );
  await page.goto("/tasks/nursery/additive");
  await page.locator('.assignment-pond [data-pond="LR1"]').click();
  const form = page.getByRole("dialog", { name: "添加劑用量" });
  await expect(form.getByText("藻", { exact: true })).toHaveCount(0);
  await form.getByText("TEST-A", { exact: true }).click();
  const create = page.getByRole("dialog", { name: "新增品項" });
  await expect(create.getByRole("textbox", { name: "品名" })).toHaveValue("TEST-A");
  await expect(create.getByRole("button", { name: "儲存品項" })).toBeDisabled();
  await choose(create.getByLabel("常用單位"), "mL");
  await create.getByRole("button", { name: "儲存品項" }).click();
  await expect(create).toHaveCount(0);
  await expect(form.locator('[name="amount"]')).toHaveValue("");
  await expect(form.locator('[name="unit"]')).toHaveValue("mL");
  await expect(form.locator(".material-key[aria-pressed=true]")).toContainText("TEST-A");
  const positions = await form
    .locator('.step-control, [name="lot"]')
    .evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().top));
  expect(Math.abs(positions[0] - positions[1])).toBeLessThan(2);
});
