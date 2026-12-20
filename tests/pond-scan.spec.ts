import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test("池位標籤直接定位池況，拒絕相機時仍可從本機照片識別", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: async () => {
          throw new DOMException("denied", "NotAllowedError");
        },
      },
    });
  });
  const response = await page.goto("/p/annan/NR2-3");
  expect(response?.headers()["permissions-policy"]).toContain("camera=(self)");
  await expect(page.getByRole("heading", { name: "NR2-3 池況" })).toBeVisible();
  await expect(page).toHaveURL(/\/ponds$/);
  await page.getByRole("button", { name: "池位連結與 QR Code" }).click();
  const code = await page.locator(".pond-qr svg").first().screenshot({ animations: "disabled" });
  await page.goto("/ponds");
  await page
    .getByRole("button", { name: "搜尋池號或批次" })
    .filter({ visible: true })
    .first()
    .click();
  await page.getByRole("button", { name: "掃描池位 QR Code" }).click();
  await expect(page.locator(".pond-scanner output")).toContainText("無法開啟相機");
  await page
    .locator('.pond-scanner input[type="file"]')
    .setInputFiles({ name: "pond.png", mimeType: "image/png", buffer: code });
  await expect(page.getByRole("heading", { name: "NR2-3 池況" })).toBeVisible();
  expect(requests.some((url) => url.includes("three-webgl"))).toBe(false);
});

test("從鏡頭讀到跨場池標後立即停止相機", async ({ page }) => {
  await page.goto("/p/hualien/E1");
  await page.getByRole("button", { name: "池位連結與 QR Code" }).click();
  const image = await page
    .locator(".pond-qr svg")
    .first()
    .evaluate((svg) => {
      const copy = svg.cloneNode(true) as SVGSVGElement;
      copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(copy.outerHTML);
    });
  await page.goto("/ponds");
  const track = await page.evaluateHandle(async (src) => {
    const code = new Image();
    code.src = src;
    await code.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 400;
    const ctx = canvas.getContext("2d")!;
    const tracks: MediaStreamTrack[] = [];
    const draw = () => ctx.drawImage(code, 0, 0, 400, 400);
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: async () => {
          const stream = canvas.captureStream(10);
          tracks.push(stream.getVideoTracks()[0]);
          window.setInterval(draw, 90);
          return stream;
        },
      },
    });
    return tracks;
  }, image);
  await page
    .getByRole("button", { name: "搜尋池號或批次" })
    .filter({ visible: true })
    .first()
    .click();
  await page.getByRole("button", { name: "掃描池位 QR Code" }).click();
  await expect(page.getByRole("heading", { name: "12E-1 池況" })).toBeVisible();
  await expect
    .poll(() =>
      track.evaluate(
        (tracks) => tracks.length > 0 && tracks.every((t) => t.readyState === "ended"),
      ),
    )
    .toBe(true);
});
