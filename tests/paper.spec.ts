import { choose } from "./controls";
import { expect, test, type Locator, type Page } from "@playwright/test";
import type {
  Board,
  Event,
  PaperForm,
  PaperIssue,
  PaperSubmit,
} from "../apps/dashboard/src/api/types";

const button = (root: Page | Locator, name: string) =>
  root.getByRole("button", { name, exact: true });
const box = (page: Page, name: string) => page.getByRole("checkbox", { name, exact: true });
const field = (page: Page, name: string) => page.getByRole("textbox", { name, exact: true });
const confirm = (page: Page) => box(page, "已核對原紙、時間及選取列");
const tabs = (page: Page) => page.getByRole("navigation", { name: "紙單流程" });
const endpoint = "/api/v1/paper";

async function issue(page: Page, kind: RegExp, ponds: string[]): Promise<PaperForm> {
  await page.goto("/paper");
  await page.getByRole("radio", { name: kind }).check();
  for (const pond of ponds) await box(page, pond).check();
  const pending = page.waitForResponse(
    (r) => new URL(r.url()).pathname === endpoint && r.request().method() === "POST",
  );
  await button(page, "建立紙單").click();
  const response = await pending;
  expect(response.ok()).toBeTruthy();
  const form: PaperForm = await response.json();
  expect(form.rows.map((row) => row.pond)).toEqual(ponds);
  await expect(page.locator(".sheet-info")).toContainText(form.id);
  await expect(button(page, "列印 1 張")).toBeEnabled();
  return form;
}

// An inner SVG filter can have the correct computed style but fail to paint
// in a WebView. Inspect the rendered preview, including its paper background.
async function lightFraction(image: Locator) {
  const png = await image.screenshot({ animations: "disabled" });
  return image.page().evaluate(async (data) => {
    const picture = new Image();
    picture.src = "data:image/png;base64," + data;
    await picture.decode();
    const canvas = document.createElement("canvas");
    canvas.width = picture.width;
    canvas.height = picture.height;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(picture, 0, 0);
    const pixels = ctx.getImageData(0, 0, picture.width, picture.height).data;
    let bright = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if ((pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3 > 175) bright++;
    }
    return bright / (picture.width * picture.height);
  }, png.toString("base64"));
}

type PaperFile = { name: string; mimeType: string; buffer: Buffer };
async function print(page: Page, pages = 1): Promise<PaperFile> {
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await expect(page.locator(".sheet-canvas .page-stock")).toHaveCSS("fill", "rgb(16, 16, 18)");
  await expect(page.locator(".print-sheets .page-stock").first()).toHaveCSS(
    "fill",
    "rgb(255, 255, 255)",
  );
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  // Chromium rounds the page box to fractional PDF points.
  const boxes = [...pdf.toString("latin1").matchAll(/\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/g)];
  expect(boxes).toHaveLength(pages);
  for (const [, w, h] of boxes) {
    expect(Math.round((Number(w) * 25.4) / 72)).toBe(210);
    expect(Math.round((Number(h) * 25.4) / 72)).toBe(297);
  }
  return { name: "sheet.pdf", mimeType: "application/pdf", buffer: pdf };
}

// Draw on the issued print template, leaving its real Data Matrix and alignment marks intact.
// The test does not call the decoder, grid mapper or digit classifier directly.
async function writeInBlue(page: Page) {
  await page.locator(".print-sheets .paper-sheet").evaluate((svg) => {
    const paths: Record<string, string> = {
      "0": "M0 -2.45 A1.45 2.45 0 0 0 0 2.45 A1.45 2.45 0 0 0 0 -2.45 Z",
      "1": "M.25 -2.4 L-.25 2.4",
      "2": "M-1.65 -1.45 Q-.1 -3.4 1.25 -2.1 C2.8 -.7 -1.35 2 -1.65 2.2 L1.7 2.1",
      // Two isolated strokes in one box must require a human decision.
      "?": "M-1 -2 L-1 2 M1 -2 L1 2",
    };
    function fill(selector: string, digits: string) {
      const cells = svg.querySelectorAll<SVGRectElement>(selector + " rect");
      digits.split("").forEach((digit, i) => {
        if (digit === " ") return;
        const { x, y, width, height } = cells[i];
        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute(
          "transform",
          "translate(" +
            (x.baseVal.value + width.baseVal.value / 2) +
            " " +
            (y.baseVal.value + height.baseVal.value / 2) +
            ")",
        );
        path.setAttribute("d", paths[digit]);
        path.setAttribute("fill", "none");
        path.setAttribute("stroke", "#1538b0");
        path.setAttribute("stroke-linecap", "round");
        path.setAttribute("stroke-width", ".58");
        svg.append(path);
      });
    }
    fill("[data-field=hour]", "00");
    fill("[data-field=minute]", "00");
    fill('[data-row="0"] [data-field=temperature]', "210");
    fill('[data-row="0"] [data-field=salinity]', " 0");
    fill('[data-row="0"] [data-field=oxygen]', " ?");
  });
}

async function photograph(page: Page): Promise<PaperFile> {
  const data = await page.locator(".print-sheets .paper-sheet").evaluate(async (svg) => {
    const image = new Image();
    image.src =
      "data:image/svg+xml;charset=utf-8," +
      encodeURIComponent(new XMLSerializer().serializeToString(svg));
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 1680;
    canvas.height = 2376;
    canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  return { name: "photo.png", mimeType: "image/png", buffer: Buffer.from(data, "base64") };
}

async function scan(page: Page, file: PaperFile) {
  await page.getByLabel("匯入紙單檔案").setInputFiles(file);
  const review = page.locator(".paper-review");
  await expect(review.or(page.locator(".scan-failures")).first()).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(".scan-progress")).toHaveCount(0, { timeout: 20_000 });
  await expect(page.locator(".scan-failures")).toHaveCount(0);
  await expect(review).toHaveAttribute("data-scanned", "true");
}

async function remove(page: Page) {
  await button(page, "移除核對頁").click();
  await button(page.getByRole("dialog"), "移除此頁").click();
  await expect(button(page, "選取照片或 PDF")).toBeVisible();
}

async function post(page: Page, id: string) {
  const path = endpoint + "/" + id + "/submit";
  const pending = page.waitForResponse(
    (r) => new URL(r.url()).pathname === path && r.request().method() === "POST",
  );
  await button(page, "確認入帳 1 列").click();
  const response = await pending;
  expect(response.ok()).toBeTruthy();
  const body: PaperSubmit = response.request().postDataJSON();
  const saved: PaperForm = await response.json();
  await expect(page.locator(".reading-success")).toContainText("這次完成 1 列");
  return { path, body, saved };
}

async function records(page: Page, id: string): Promise<Event[]> {
  const response = await page.request.get("/api/v1/events", {
    params: { site: "annan", search: id },
  });
  expect(response.ok()).toBeTruthy();
  return (await response.json()).items;
}

test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map((e) => e.message)).toEqual([]);
});

test("實際 A4 列印與回掃，辨別空白、零及疑義，核對後逐列入帳且不可重複", async ({ page }) => {
  test.setTimeout(75_000);
  const form = await issue(page, /水質巡測/, ["NR3-5", "NR4-2"]);
  const blank = await print(page);
  await writeInBlue(page);
  const filled = await print(page);
  const photo = await photograph(page);
  const serial = form.id.slice(0, 8).toUpperCase();
  await button(tabs(page), "掃描回填").click();
  const row1 = box(page, "選取第 1 列 NR3-5");
  const row2 = box(page, "選取第 2 列 NR4-2");
  const temperature = field(page, "第 1 列 NR3-5 水溫");

  await test.step("空白紙單可配對，沒有資料時即使勾選也不可送出", async () => {
    await scan(page, blank);
    await expect(page.locator(".review-title")).toContainText(serial);
    await expect(row1).not.toBeChecked();
    await expect(row2).not.toBeChecked();
    await expect(temperature).toHaveValue("");
    await expect(button(page, "確認入帳 0 列")).toBeDisabled();
    await field(page, "現場時間時").fill("00");
    await field(page, "現場時間分").fill("00");
    await row1.check();
    await expect(confirm(page)).toBeDisabled();
    await expect(button(page, "確認入帳 1 列")).toBeDisabled();
    expect(await records(page, form.id)).toEqual([]);
    await remove(page);
  });

  await test.step("藍筆讀值、未測、同格兩筆與人工訂正", async () => {
    await scan(page, filled);
    await expect(page.locator(".review-title")).toContainText(serial);
    await expect(field(page, "現場時間時")).toHaveValue("00");
    await expect(field(page, "現場時間分")).toHaveValue("00");
    await expect(temperature).toHaveValue("21.0");
    await expect(field(page, "第 1 列 NR3-5 鹽度")).toHaveValue("0");
    await expect(field(page, "第 1 列 NR3-5 pH")).toHaveValue("");
    await expect(field(page, "第 1 列 NR3-5 溶氧")).toHaveAttribute("aria-invalid", "true");
    await expect(row1).toBeChecked();
    await expect(row2).not.toBeChecked();
    await expect(confirm(page)).toBeDisabled();
    expect(await lightFraction(page.locator(".matched-row"))).toBeLessThan(0.25);
    await button(page, "檢視原色").click();
    expect(await lightFraction(page.locator(".entire-page"))).toBeGreaterThan(0.75);
    await button(page.getByRole("dialog"), "完成").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await button(page, "1 格待核").click();
    await expect(field(page, "第 1 列 NR3-5 溶氧")).toBeFocused();
    await button(page, "第 1 列 NR3-5 溶氧 確認留白").click();
    await expect(button(page, "1 格待核")).toHaveCount(0);
    await confirm(page).check();
    await temperature.fill("21.5");
    await expect(confirm(page)).not.toBeChecked();
    await expect(button(page, "確認入帳 1 列")).toBeDisabled();
    await page.getByLabel("匯入紙單檔案").setInputFiles(photo);
    await expect(page.locator(".scan-failures")).toContainText("已在核對清單中", {
      timeout: 20_000,
    });
    await expect(temperature).toHaveValue("21.5");
    await button(page, "關閉辨識提醒").click();
    expect(await records(page, form.id)).toEqual([]);
  });

  await confirm(page).check();
  const { saved, body, path } = await post(page, form.id);
  expect(body).toEqual({
    confirmed: true,
    at: form.date + "T00:00:00+08:00",
    rows: [{ index: 0, temperature: 21.5, salinity: 0, version: expect.any(Number) }],
  });
  expect(saved.rows[0].entryId).toBeTruthy();
  expect(saved.rows[1].entryId).toBeUndefined();

  await test.step("同內容重送沿用原紀錄，有差異時保護既有讀值", async () => {
    const retry = await page.request.post(path, { data: body });
    expect(retry.ok()).toBeTruthy();
    expect(await retry.json()).toEqual(saved);
    const changed = await page.request.post(path, {
      data: { ...body, rows: [{ ...body.rows[0], temperature: 25 }] },
    });
    expect(changed.status()).toBe(409);
    expect(await records(page, form.id)).toMatchObject([
      { id: saved.rows[0].entryId, paperId: form.id, paperIndex: 0, pond: "NR3-5", kind: "water" },
    ]);
    await remove(page);
    await scan(page, photo);
    await expect(row1).toHaveCount(0);
    await expect(page.locator(".review-line").first()).toContainText("21.5");
    await expect(page.locator(".review-line").first()).toContainText("保留原登記");
    await expect(row2).not.toBeChecked();
    await expect(button(page, "確認入帳 0 列")).toBeDisabled();
  });

  await test.step("後續手動補登沿用鎖定時間，原列仍可回查", async () => {
    await remove(page);
    await button(page, "手動回填").click();
    await page.getByPlaceholder("單號、眼標、池號或日期").fill(form.id);
    await expect(page.locator(".paper-status")).toContainText("部分登記");
    await button(page, "手動回填").click();
    await expect(page.locator(".fixed-time")).toContainText("00:00");
    await field(page, "第 2 列 NR4-2 pH").fill("8.1");
    await confirm(page).check();
    const last = await post(page, form.id);
    expect(last.saved.at).toBe(saved.at);
    expect(last.saved.rows[0]).toEqual(saved.rows[0]);
    expect(last.saved.rows[1].reading).toMatchObject({ index: 1, ph: 8.1 });
    expect(await records(page, form.id)).toHaveLength(2);
    await remove(page);
    await scan(page, photo);
    await expect(page.locator(".reading-success")).toContainText("此單已全部入帳");
    await expect(page.getByRole("button", { name: /確認入帳/ })).toHaveCount(0);
  });
});

test("多頁開單中途遺失回應，只重試尚未收到的單號，紙單順序不變", async ({ page }) => {
  const attempts: PaperIssue[] = [];
  await page.route("**/api/v1/paper", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    attempts.push(route.request().postDataJSON());
    if (attempts.length !== 2) return route.continue();
    const saved = await route.fetch();
    expect(saved.ok()).toBeTruthy();
    await route.abort("failed");
  });
  await page.goto("/paper");
  await page.getByRole("checkbox", { name: /全選篩選結果/ }).check();
  const selected = await page
    .locator(".issue-list input:checked")
    .evaluateAll((items) => items.map((i) => i.getAttribute("aria-label")));
  expect(selected.length).toBeGreaterThan(16);
  const total = Math.ceil(selected.length / 16);
  await button(page, "建立紙單").click();
  await button(page, "重試未完成紙單").click();
  await expect(button(page, "列印 " + total + " 張")).toBeEnabled();
  expect(attempts).toHaveLength(total + 1);
  expect(attempts[1]).toEqual(attempts[2]);
  const pages = attempts.filter((_, i) => i !== 1);
  expect(new Set(pages.map((p) => p.id)).size).toBe(total);
  expect(pages.flatMap((p) => p.rows.map((r) => r.pond))).toEqual(selected);
  await expect(page.locator(".print-sheets .paper-sheet")).toHaveCount(total);
  await print(page, total);
  await button(page, "下一張").click();
  await expect(page.locator(".sheet-info")).toContainText(pages[1].id);
});

test.describe("手機紙單", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("肥育巡檢依原單補登，核對公母數並保留原記號，不自動扣除死亡數", async ({ page }) => {
    async function pond() {
      const response = await page.request.get("/api/v1/board");
      expect(response.ok()).toBeTruthy();
      const data: Board = await response.json();
      return data.ponds.find((p) => p.site === "annan" && p.code === "MT1-6")!;
    }
    const before = await pond();
    const form = await issue(page, /肥育巡檢/, ["MT1-6"]);
    await button(tabs(page), "已開紙單").tap();
    await page.getByPlaceholder("單號、眼標、池號或日期").fill(form.id);
    await button(page, "補印").tap();
    await expect(page.locator(".sheet-info")).toContainText(form.id);
    await button(page, "返回").tap();
    await button(page, "手動回填").tap();
    const prefix = "第 1 列 MT1-6 ";
    await field(page, "現場時間時").fill("00");
    await field(page, "現場時間分").fill("00");
    await field(page, prefix + "總隻數").fill("11");
    await field(page, prefix + "母蝦").fill("4");
    await field(page, prefix + "公蝦").fill("8");
    await expect(page.getByText("公母隻數加總與總隻數不符")).toBeVisible();
    await expect(confirm(page)).toBeDisabled();
    await field(page, prefix + "公蝦").fill("7");
    await field(page, prefix + "脫殼數").fill("0");
    await field(page, prefix + "死亡數").fill("1");
    await choose(page.getByLabel(prefix + "殘餌 M", { exact: true }), "no");
    await button(page, prefix + "備註").tap();
    await field(page, prefix + "原紙備註").fill("4F7M，K 欄記號 X 待核對");
    await confirm(page).check();
    const { body } = await post(page, form.id);
    expect(body.rows[0]).toMatchObject({
      count: 11,
      femaleCount: 4,
      maleCount: 7,
      molts: 0,
      deaths: 1,
      residualM: "no",
      note: "4F7M，K 欄記號 X 待核對",
    });
    expect(body.rows[0].residualK).toBeUndefined();
    expect((await pond()).holdings).toEqual(before.holdings);
    expect(await records(page, form.id)).toMatchObject([
      { pond: "MT1-6", kind: "journal", paperIndex: 0 },
    ]);
    await page.goto("/reports");
    await button(page, "切換報表條件").tap();
    await choose(page.getByRole("combobox", { name: "池缸", exact: true }), "MT1-6");
    await button(page, "切換報表條件").tap();
    await button(page, "作業").tap();
    const check = page.getByRole("region", { name: "巡檢紙單" });
    await expect(check).toContainText("4F7M，K 欄記號 X 待核對");
    await expect(check.locator("dd")).toHaveText(["11", "4", "7", "0", "1", "無", "—"]);
    await check.getByRole("button", { name: /第 1 列/ }).tap();
    await expect(page.getByRole("searchbox")).toHaveValue(form.id);
    await expect(page.locator(".log-row").first()).toContainText("MT1-6");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
  });
});
