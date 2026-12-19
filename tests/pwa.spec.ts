import { expect, test, type Page } from "@playwright/test";

async function controlled(page: Page) {
  await page.goto("/");
  await page.waitForFunction(() => Boolean(navigator.serviceWorker?.controller));
}

async function cachedPages(page: Page) {
  return page.evaluate(async () => {
    const keys: string[] = [];
    for (const name of await caches.keys()) {
      const store = await caches.open(name);
      for (const item of await store.keys()) keys.push(item.url);
    }
    return keys;
  });
}

test("安裝資訊、圖示尺寸和遮罩安全區", async ({ page, context, request }) => {
  await controlled(page);
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    "href",
    "/manifest.webmanifest",
  );
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    "href",
    "/apple-touch-icon.png",
  );
  const response = await request.get("/manifest.webmanifest");
  expect(response.headers()["content-type"]).toContain("application/manifest+json");
  const manifest = await response.json();
  expect(manifest).toMatchObject({
    id: "/",
    scope: "/",
    start_url: "/",
    display: "standalone",
    theme_color: "#000000",
    background_color: "#000000",
    icons: [
      { sizes: "192x192", purpose: "any" },
      { sizes: "512x512", purpose: "any" },
      { sizes: "512x512", purpose: "maskable" },
    ],
  });
  const actual = await page.evaluate(
    async (icons: { src: string; purpose: string }[]) => {
      const sizes: number[] = [];
      for (const icon of icons) {
        const image = new Image();
        image.src = icon.src;
        await image.decode();
        if (image.naturalWidth !== image.naturalHeight) throw new Error("圖示必須為正方形");
        sizes.push(image.naturalWidth);
        if (icon.purpose !== "maskable") continue;
        const n = image.naturalWidth;
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = n;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(image, 0, 0);
        const pixels = ctx.getImageData(0, 0, n, n).data;
        let ink = 0;
        for (let i = 0; i < n * n; i++) {
          const j = i * 4;
          if (pixels[j + 3] !== 255) throw new Error("遮罩圖示含透明像素");
          if (pixels[j] === 163 && pixels[j + 1] === 31 && pixels[j + 2] === 52) continue;
          const radius = Math.hypot((i % n) + 0.5 - n / 2, Math.floor(i / n) + 0.5 - n / 2);
          if (radius > n * 0.4) throw new Error("標誌超出遮罩安全區");
          ink++;
        }
        if (ink < n * n * 0.1) throw new Error("遮罩圖示缺少可辨識標誌");
      }
      return sizes;
    },
    [...manifest.icons, { src: "/apple-touch-icon.png", purpose: "apple" }],
  );
  expect(actual).toEqual([192, 512, 512, 180]);
  const protocol = await context.newCDPSession(page);
  const { installabilityErrors } = await protocol.send("Page.getInstallabilityErrors");
  expect(installabilityErrors).toEqual([]);
  await protocol.detach();

  const offer = await page.evaluate(() => {
    let prompts = 0;
    const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
      prompt: async () => {
        prompts++;
      },
    });
    window.dispatchEvent(event);
    window.dispatchEvent(new Event("appinstalled"));
    return { deferred: event.defaultPrevented, prompts };
  });
  expect(offer).toEqual({ deferred: true, prompts: 0 });
});

test("離線只顯示公開重試頁，恢復後回到原工作區", async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await controlled(page);
  const expected = [new URL("/offline.html", page.url()).href];
  await page.goto("/records");
  await expect(page.locator(".log-row").first()).toBeVisible();
  expect(await cachedPages(page)).toEqual(expected);
  await context.setOffline(true);
  try {
    const paper = await page.goto("/paper", { waitUntil: "domcontentloaded" });
    expect(paper?.fromServiceWorker()).toBe(true);
    await expect(page.getByRole("heading", { name: "暫時無法連線" })).toBeVisible();
    await expect(page.locator("html")).toHaveCSS("background-color", "rgb(0, 0, 0)");
    await page.evaluate(() => localStorage.setItem("field.appearance", "light"));
    const response = await page.goto("/logbook", { waitUntil: "domcontentloaded" });
    expect(response?.fromServiceWorker()).toBe(true);
    await expect(page.getByRole("heading", { name: "暫時無法連線" })).toBeVisible();
    await expect(page.locator("html")).toHaveCSS("background-color", "rgb(250, 249, 246)");
    await expect(page.locator("input,form,textarea")).toHaveCount(0);
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
    const blocked = await page.evaluate(async () =>
      Promise.all(
        [
          fetch("/api/v1/session"),
          fetch("/api/v1/board"),
          fetch("/healthz"),
          fetch("/api/v1/work", { method: "POST", body: "{}" }),
        ].map((r) =>
          r.then(
            () => false,
            () => true,
          ),
        ),
      ),
    );
    expect(blocked).toEqual([true, true, true, true]);
    await page.getByRole("button", { name: "重新連線" }).click();
    await expect(page.getByRole("status")).toContainText("尚未連上");
    expect(await cachedPages(page)).toEqual(expected);
  } finally {
    // Chromium can report online throughout DevTools' offline simulation.
    const simulateOnlineEvent = await page.evaluate(() => navigator.onLine);
    await context.setOffline(false);
    if (simulateOnlineEvent) await page.evaluate(() => window.dispatchEvent(new Event("online")));
  }
  await expect(page.getByRole("heading", { name: "場務交班", exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/logbook$/);
  expect(await cachedPages(page)).toEqual(expected);
});
