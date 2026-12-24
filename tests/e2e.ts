import { existsSync } from "node:fs";
import { chromium } from "playwright-core";

const base = process.env.E2E_BASE_URL ?? "https://127.0.0.1:5173";
const tls = { rejectUnauthorized: false } as const;

const created = await fetch(`${base}/api/letters`, {
  tls,
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    title: "Smoke letter",
    author: "Tester",
    music: "",
    paragraphs: ["First paragraph.", "Second paragraph."],
  }),
} as RequestInit);
if (!created.ok) throw new Error(`Publish failed: ${created.status}`);
const { id } = await created.json();

const systemChromium = process.env.CHROMIUM_PATH ?? "/usr/bin/chromium";
const browser = await chromium.launch({
  ...(existsSync(systemChromium) ? { executablePath: systemChromium } : {}),
  args: ["--no-sandbox"],
});
try {
  const page = await browser.newPage({ ignoreHTTPSErrors: true });
  await page.goto(`${base}/#/write`, { waitUntil: "domcontentloaded" });
  await page.getByLabel(/Title/).fill("E2E draft");
  await page.getByLabel(/Your letter/).fill("Typed in the smoke test.");

  await page.goto(`${base}/#/letter/${id}`, { waitUntil: "domcontentloaded" });
  await page.locator(".cover").click();
  await page.getByText("First paragraph.").waitFor();
  await page.keyboard.press("ArrowRight");
  await page.getByText("Second paragraph.").waitFor();
  console.log("e2e smoke ok");
} finally {
  await browser.close();
}
