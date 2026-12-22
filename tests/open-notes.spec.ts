import { expect, test, type Page } from "@playwright/test";

const frame = (page: Page) => page.locator(".annotation[data-seen] .annotation-frame");
// Every element's place, to prove the overlay moves nothing.
const layout = (page: Page, scope: string) =>
  page.locator(scope).evaluate((root) =>
    [...root.querySelectorAll("*")]
      .filter((el) => !el.closest(".annotation"))
      .map((el) => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return [el.tagName, x, y, width, height].map((v) =>
          typeof v === "number" ? Math.round(v * 2) / 2 : v,
        );
      }),
  );
async function notes(page: Page, on: boolean) {
  await page.evaluate((v) => localStorage.setItem("field.notes", v), on ? "1" : "0");
  await page.reload();
}
async function settled(page: Page, scope: string) {
  await expect(page.locator(scope)).toBeVisible();
  let last = "";
  await expect
    .poll(
      async () => {
        const now = JSON.stringify(await layout(page, scope));
        const same = now === last;
        last = now;
        return same;
      },
      { intervals: [250] },
    )
    .toBe(true);
  return JSON.parse(last) as unknown;
}

test("註解以虛線框疊在元件上，滑過才說明，不擋原本的操作", async ({ page }) => {
  await page.goto("/work");
  await expect(page.getByRole("heading", { name: "育成", exact: true })).toBeVisible();
  await expect(page.locator(".annotation")).toHaveCount(0);
  await page.getByRole("button", { name: /帳號與資料來源/ }).click();
  const settings = page.getByRole("dialog", { name: "設定" });
  await settings
    .getByRole("group", { name: "待確認註解" })
    .getByRole("button", { name: "顯示" })
    .click();
  await settings.getByRole("button", { name: /要問場方的事/ }).click();
  await expect(settings).toContainText("用秤的（g），還是用量筒（mL）");
  // The page behind the dialog is not framed over it.
  await expect(frame(page)).toHaveCount(0);
  await settings.getByRole("button", { name: "完成" }).click();
  await page.reload();
  await expect(frame(page)).toHaveCount(1);
  const note = page.getByRole("note", { name: "待確認" });
  await expect(note).toHaveCount(0);
  const water = page.locator("#station-tasks").getByRole("link", { name: "水質紀錄" });
  await water.hover();
  await expect(note).toContainText("目前做法");
  await page.mouse.move(2, 2);
  await expect(note).toHaveCount(0);
  await water.click();
  await expect(page).toHaveURL("/tasks/grow/water");
});

for (const [name, path, pick] of [
  ["流程頁", "/work", ""],
  ["添加劑", "/tasks/nursery/additive", "dialog"],
  ["投餵", "/tasks/grow/feed", "dialog"],
  ["鏡檢", "/tasks/nursery/check", "dialog"],
  ["秤重", "/tasks/grow/sample", "dialog"],
  ["送檢", "/tasks/grow/lab", "dialog"],
  ["肥育巡檢", "/tasks/finish/checklist", "dialog"],
] as const)
  test("開啟註解不改變版面 · " + name, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(path);
    const scope = pick ? "[role=dialog]" : "main.page";
    const seen: unknown[] = [];
    for (const on of [false, true]) {
      await notes(page, on);
      if (pick) await page.locator(".assignment-group button").first().click();
      seen.push(await settled(page, scope));
      await expect(frame(page)).toHaveCount(on ? (name === "肥育巡檢" ? 2 : 1) : 0);
    }
    expect(seen[1]).toEqual(seen[0]);
  });

test.describe("手機註解", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("點框角的問號看說明，再點收起", async ({ page }) => {
    await page.goto("/work");
    await notes(page, true);
    await page.goto("/tasks/nursery/additive");
    await page.locator(".assignment-group button").first().tap();
    const mark = page.getByRole("dialog").getByRole("button", { name: "待確認 2 項" });
    await mark.tap();
    await expect(page.getByRole("note")).toContainText("育苗缸最多裝多少水");
    await mark.tap();
    await expect(page.getByRole("note")).toHaveCount(0);
  });
});

test("待盤點時圖中央直接說明，選中的圓點落在該階段圖示正後方", async ({ page }) => {
  await page.route("**/api/v1/board*", async (route) => {
    const reply = await route.fetch();
    const board = await reply.json();
    for (const p of board.ponds.filter((x: { code: string }) => /^LR[12]$/.test(x.code)))
      p.pendingInventory = true;
    await route.fulfill({ response: reply, json: board });
  });
  await page.goto("/work");
  const flow = page.getByRole("group", { name: "標準養殖流程" });
  for (const name of ["育苗", "催熟", "育成"]) {
    const station = flow.getByRole("button", { name, exact: true });
    await station.click();
    if (name === "育苗") await expect(page.locator(".cycle-center")).toContainText("池待盤點");
    await expect
      .poll(async () => {
        const a = await page.locator(".cycle-marker i").boundingBox();
        const b = await station.locator(".station-illustration").boundingBox();
        if (!a || !b) return 99;
        return Math.max(
          Math.abs(a.x + a.width / 2 - b.x - b.width / 2),
          Math.abs(a.y + a.height / 2 - b.y - b.height / 2),
        );
      })
      .toBeLessThan(1.5);
  }
});
