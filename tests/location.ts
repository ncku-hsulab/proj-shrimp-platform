import { expect, type Page } from "@playwright/test";

type Place = "安南試驗場" | "花蓮場";
type Area = "work" | "browse";
const pages: Record<string, string> = {
  "/records": "作業紀錄",
  "/journal": "月記",
  "/logbook": "場務交班",
  "/transfers": "跨場交接",
  "/ponds": "依池登記",
  "/materials": "餌料與添加劑",
  "/families": "家系與批次",
  "/breeding": "種蝦與繁殖",
  "/reports": "池期報表",
  "/month": "全場月報",
  "/analysis": "育成分析",
  "/batches": "批次追溯",
};
const reports = ["/reports", "/month", "/analysis", "/batches", "/dashboard"];
const compact = (page: Page) => (page.viewportSize()?.width ?? 1440) <= 960;

export async function enter(page: Page, area: Area, place: Place = "安南試驗場") {
  if (new URL(page.url()).pathname !== "/") {
    if (compact(page)) {
      await page.locator(".site-switch").click();
      await page.getByRole("button", { name: "回首頁", exact: true }).click();
    } else await page.getByRole("link", { name: "回首頁", exact: true }).click();
  }
  const sites = page.getByRole("navigation", { name: "選擇場域" });
  await sites.getByRole("link", { name: place }).click();
  await page
    .getByRole("navigation", { name: "選擇入口" })
    .getByRole("link", { name: area === "browse" ? "分析瀏覽" : "作業流程" })
    .click();
  await expect(page.locator("main.page")).toHaveAttribute("data-area", area);
  await expect(page.locator(".site-caption")).toHaveText(place);
}

// On phones settings sit in the site menu.
export async function openSettings(page: Page) {
  if (compact(page)) await page.locator(".site-switch").click();
  await page.locator(".account").click();
}

export async function visit(page: Page, path: string, place?: Place) {
  const browse = reports.includes(path);
  const area = browse ? "browse" : "work";
  const main = page.locator("main.page");
  await expect(main).toBeVisible();
  if ((await main.getAttribute("data-area")) !== area || place) await enter(page, area, place);
  if (new URL(page.url()).pathname === path) return;
  const mobile = compact(page);
  const shortcut = mobile && !browse && ["/work", "/records", "/ponds", "/journal"].includes(path);
  if (mobile && !browse && !shortcut) await page.getByRole("button", { name: "作業選單" }).click();
  if (["/materials", "/families", "/breeding"].includes(path))
    await page.getByRole("button", { name: "基本資料" }).click();
  if (!mobile && ["/transfers", "/logbook"].includes(path))
    await page.getByRole("button", { name: "交班與交接" }).click();
  const nav = page.getByRole("navigation", {
    name: shortcut ? "作業捷徑" : browse ? (mobile ? "總覽導覽" : "分析導覽") : "作業導覽",
  });
  const label = pages[path] ?? (browse ? "場域總覽" : "作業流程");
  await nav.getByRole("link", { name: label }).click();
  await expect(page).toHaveURL(path);
  if (!browse && mobile)
    await expect(page.getByRole("dialog", { name: "作業選單" })).toHaveCount(0);
}

export async function switchEast(page: Page) {
  const path = new URL(page.url()).pathname;
  if (
    path.startsWith("/stages/") ||
    path.startsWith("/tasks/") ||
    path === "/" ||
    path === "/work"
  ) {
    await enter(page, "work", "花蓮場");
    if (path === "/tasks/grow/additive" || path === "/tasks/grow/close") {
      if (compact(page)) await page.getByRole("button", { name: "育成", exact: true }).click();
      if (path.endsWith("/close"))
        await page.getByRole("button", { name: "收成清池", exact: true }).click();
      await page
        .locator("#station-tasks")
        .getByRole("link", { name: path.endsWith("/close") ? "清池封存" : "添加劑用量" })
        .click();
    }
  } else await visit(page, path, "花蓮場");
}
