import { expect, test, type Page } from "@playwright/test";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

// The same projection drives the Three camera and SVG hit targets. The
// renderer has separate integration coverage on WebGL-capable workers.
test.use({ launchOptions: { args: ["--disable-webgl"] } });
test("從當下視角折返，選取和鍵盤目標不換節點", async ({ page }) => {
  await page.goto("/dashboard");
  const pond = page.locator('[data-pond-code="M1"]');
  await pond.click();
  const node = await pond.elementHandle();
  if (!node) throw new Error("缺少池位");
  const width = () =>
    page.locator(".site-plan").evaluate((el) => (el as SVGSVGElement).viewBox.baseVal.width);
  const before = await width();
  const time = Date.now();
  await page.clock.install({ time });
  await page.clock.pauseAt(time + 1000);
  const aim = async (name: string, ms: number) => {
    await button(page, name).evaluate((el) => (el as HTMLButtonElement).click());
    await page.clock.runFor(ms);
  };
  await aim("平面", 260);
  const middle = await width();
  expect(middle).toBeLessThan(before);
  expect(middle).toBeGreaterThan(1800);
  await expect(page.locator(".site-figure[data-orbit]")).toHaveCount(1);
  await aim("立體", 80);
  const turned = await width();
  expect(turned).toBeGreaterThanOrEqual(middle);
  expect(turned).toBeLessThan(before);
  await page.clock.runFor(680);
  await expect.poll(width).toBe(before);
  await aim("平面", 720);
  await expect.poll(width).toBe(1800);
  expect(await node.evaluate((el) => el.isConnected && el.getAttribute("aria-pressed"))).toBe(
    "true",
  );
  await node.dispose();
  await expect(page.locator(".site-figure[data-orbit]")).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await aim("立體", 1);
  await expect.poll(width).toBe(before);
  await expect(page.locator(".site-figure[data-orbit]")).toHaveCount(0);
});

test("清單與立體圖的池況能滑入滑出，鍵盤可從原處開關", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 575 });
  await page.goto("/dashboard");
  const right = page.locator("#pond-inspector");
  const close = button(page, "收合池況");
  const open = button(page, "展開池況");
  await expect(close).toBeVisible();
  for (const mode of ["立體", "清單"]) {
    if (mode === "清單") {
      await button(page, mode).click();
      await expect(page.locator(".stream-pond").first()).toBeVisible();
    }
    const x = await right.evaluate((el) => el.getBoundingClientRect().x);
    for (const toggle of [close, open]) {
      // Pause at the browser event: the driver can take longer than the
      // transition to resolve the inspector again on loaded workers.
      await right.evaluate((el) => {
        function capture(event: Event) {
          if (event.target !== el || (event as TransitionEvent).propertyName !== "translate")
            return;
          el.removeEventListener("transitionrun", capture);
          el.getAnimations()
            .find((a) => a instanceof CSSTransition && a.transitionProperty === "translate")
            ?.pause();
        }
        el.addEventListener("transitionrun", capture);
      });
      await toggle.press("Enter");
      await expect
        .poll(() =>
          right.evaluate((el) => el.getAnimations().some((a) => a.playState === "paused")),
        )
        .toBe(true);
      const half = await right.evaluate((el) => {
        const movement = el
          .getAnimations()
          .find((a) => a instanceof CSSTransition && a.transitionProperty === "translate");
        if (!movement?.effect) return null;
        movement.pause();
        movement.currentTime = Number(movement.effect.getTiming().duration) * 0.3;
        const mid = el.getBoundingClientRect().x;
        movement.play();
        return mid;
      });
      expect(half).toBeGreaterThan(x);
      expect(half).toBeLessThan(1280);
      const next = toggle === close ? open : close;
      await expect(next).toBeFocused();
      await expect(right).toHaveCSS("visibility", toggle === close ? "hidden" : "visible");
      await expect.poll(() => right.evaluate((el) => el.getAnimations().length)).toBe(0);
    }
  }
});

test("改變左欄寬度不淡出、重建或重設池況捲動，換池才回頂端", async ({ page }) => {
  await page.setViewportSize({ width: 1220, height: 510 });
  await page.goto("/dashboard");
  const right = page.locator("#pond-inspector");
  await page.locator('[data-pond-code="NR2-3"]').click();
  await expect(right.locator(".measure-select")).toBeVisible();
  await right.evaluate((el) => {
    el.scrollTop = 85;
  });
  await expect(right).toHaveAttribute("data-condensed", "");
  const close = button(page, "收合池況");
  await expect(close).toBeInViewport({ ratio: 1 });
  for (const name of ["展開側欄", "收合側欄"]) {
    const settled = await button(page, name).evaluate(async (trigger) => {
      const panel = document.querySelector("#pond-inspector")!;
      const anchor = panel.querySelector("h2")!;
      const x = panel.getBoundingClientRect().x;
      const y = panel.scrollTop;
      (trigger as HTMLButtonElement).click();
      const start = performance.now();
      do {
        await new Promise(requestAnimationFrame);
        const style = getComputedStyle(panel);
        if (
          !anchor.isConnected ||
          !panel.contains(anchor) ||
          style.opacity !== "1" ||
          style.visibility !== "visible" ||
          panel.getBoundingClientRect().x !== x ||
          panel.scrollTop !== y ||
          (CSS.supports("selector(:active-view-transition)") &&
            document.documentElement.matches(":active-view-transition"))
        )
          return false;
      } while (performance.now() - start < 400);
      return true;
    });
    expect(settled).toBe(true);
  }
  await close.click();
  await expect(right).toHaveCSS("visibility", "hidden");
  await button(page, "展開池況").click();
  await expect(close).toBeInViewport({ ratio: 1 });
  await expect(right).toHaveAttribute("data-condensed", "");
  await page.locator('[data-pond-code="M1"]').click();
  await expect(right.getByRole("heading", { name: "M1", exact: true })).toBeInViewport();
  await expect.poll(() => right.evaluate((el) => el.scrollTop)).toBe(0);
  await expect(page.locator(".field-canvas")).toBeInViewport({ ratio: 1 });
});

test("畫面變寬時，標籤的指示線每一幀都指著同一池", async ({ page }) => {
  await page.setViewportSize({ width: 1144, height: 795 });
  await page.goto("/dashboard");
  await page.locator('[data-pond-code="M1"]').click();
  const tag = page.locator(".map-beacon");
  await expect(tag.locator("b")).toHaveText("M1");
  await tag.evaluate(async (el) => {
    await Promise.allSettled(el.getAnimations({ subtree: true }).map((a) => a.finished));
  });
  for (const name of ["收合池況", "展開池況", "展開側欄", "收合側欄"]) {
    const maxDrift = await button(page, name).evaluate(async (trigger) => {
      const label = document.querySelector(".map-beacon")!;
      const marker = document.querySelector(".plan-selected")!;
      (trigger as HTMLButtonElement).click();
      const start = performance.now();
      let max = 0;
      do {
        await new Promise(requestAnimationFrame);
        const dot = marker.getBoundingClientRect();
        const box = label.getBoundingClientRect();
        const style = getComputedStyle(label, "::after");
        const dx = box.left + parseFloat(style.left) - (dot.left + dot.width / 2);
        const distance = parseFloat(style.height) + 6;
        const tip = label.classList.contains("below") ? box.top - distance : box.bottom + distance;
        max = Math.max(max, Math.abs(dx), Math.abs(tip - dot.top - dot.height / 2));
      } while (performance.now() - start < 405);
      return max;
    });
    expect(maxDrift, name).toBeLessThan(2);
  }
});
