import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";

const base = "https://127.0.0.1:5173";
const out = "/tmp/opencode/design-eval";
await mkdir(out, { recursive: true });

const created = await fetch(`${base}/api/letters`, {
  tls: { rejectUnauthorized: false },
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    title: "A letter, just because",
    author: "Your favorite person",
    music: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    paragraphs: [
      "Dear you, some things are easier to say slowly, one paragraph at a time. This is one of them.",
      "I've been thinking about how rarely we get stillness — so here is a small, quiet corner of the internet, made only for you. Thank you for reading.",
      "Thank you for being you. More soon, I promise.",
    ],
  }),
} as RequestInit);
if (!created.ok) throw new Error(`publish ${created.status}`);
const { id } = await created.json();
const url = `${base}/#/letter/${id}`;

const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const report: Record<string, unknown> = { id };

try {
  // Desktop
  const desktop = await browser.newContext({
    viewport: { width: 1100, height: 850 },
    ignoreHTTPSErrors: true,
  });
  const page = await desktop.newPage();
  await page.goto(`${base}/#/write`, { waitUntil: "domcontentloaded" });
  await page.locator(".catalog-trigger").first().waitFor();
  await page.screenshot({ path: `${out}/desktop-builder.png`, fullPage: true });

  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.locator(".cover").waitFor();
  await page.screenshot({ path: `${out}/desktop-cover.png` });
  report.desktopCover = await page.evaluate(() => ({
    overflowX: document.documentElement.scrollWidth > innerWidth,
    titleSize: getComputedStyle(document.querySelector(".cover-title")!)
      .fontSize,
  }));

  await page.locator(".cover").click();
  await page.locator(".reading .paragraph").waitFor();
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/desktop-para1.png` });
  const audio = page.locator("audio");
  report.audioAfterOpen = await audio.evaluate((el: HTMLAudioElement) => ({
    paused: el.paused,
    muted: el.muted,
    controls: el.controls,
    loop: el.loop,
  }));

  await page.keyboard.press("ArrowRight");
  await page.locator(".reading .paragraph").waitFor();
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/desktop-para2.png` });

  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.locator(".closing").waitFor();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${out}/desktop-closing.png` });

  // Keyboard: tab through toolbar on cover
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.locator(".cover").waitFor();
  const focusTrail: string[] = [];
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press("Tab");
    focusTrail.push(
      await page.evaluate(
        () =>
          document.activeElement?.getAttribute("aria-label") ||
          document.activeElement?.tagName,
      ),
    );
  }
  report.keyboardFocus = focusTrail;
  await desktop.close();

  // Mobile
  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    ignoreHTTPSErrors: true,
  });
  const mpage = await mobile.newPage();
  await mpage.goto(`${base}/#/write`, { waitUntil: "domcontentloaded" });
  await mpage.locator(".catalog-trigger").first().waitFor();
  await mpage.screenshot({ path: `${out}/mobile-builder.png`, fullPage: true });
  report.mobileBuilderOverflowX = await mpage.evaluate(
    () => document.documentElement.scrollWidth > innerWidth,
  );

  await mpage.goto(url, { waitUntil: "domcontentloaded" });
  await mpage.locator(".cover").waitFor();
  await mpage.screenshot({ path: `${out}/mobile-cover.png` });
  await mpage.touchscreen.tap(195, 420);
  await mpage.locator(".reading .paragraph").waitFor();
  await mpage.waitForTimeout(1000);
  await mpage.screenshot({ path: `${out}/mobile-para1.png` });
  report.mobilePara = await mpage.evaluate(() => ({
    overflowX: document.documentElement.scrollWidth > innerWidth,
    scrollHeight: document.documentElement.scrollHeight,
    innerHeight,
  }));
  await mpage.touchscreen.tap(30, 420);
  await mpage.waitForTimeout(700);
  report.backToCover = await mpage.locator(".cover").count();
  await mobile.close();

  // Reduced motion
  const reduced = await browser.newContext({
    viewport: { width: 1100, height: 850 },
    ignoreHTTPSErrors: true,
    reducedMotion: "reduce",
  });
  const rpage = await reduced.newPage();
  await rpage.goto(url, { waitUntil: "domcontentloaded" });
  await rpage.locator(".cover").click();
  await rpage.locator(".reading .paragraph").waitFor();
  report.reducedMotionFade = await rpage.evaluate(
    () => getComputedStyle(document.querySelector(".reading")!).animationName,
  );
  await reduced.close();
} finally {
  await browser.close();
}
console.log(JSON.stringify(report, null, 2));
