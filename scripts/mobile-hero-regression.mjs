/**
 * Mobile hero responsive regression (Playwright).
 * Run: npx playwright install chromium && node scripts/mobile-hero-regression.mjs
 * Requires local server at BASE_URL (default http://localhost:3010).
 */
import { chromium, devices } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const BASE_URL = process.env.BASE_URL || "http://localhost:3010";
const OUT = join(process.cwd(), "tmp", "mobile-hero-regression");

const MOBILE = [
  [320, 568],
  [360, 640],
  [360, 800],
  [375, 667],
  [375, 812],
  [390, 844],
  [393, 852],
  [412, 915],
  [414, 896],
  [430, 932],
];

const LANDSCAPE = [
  [667, 375],
  [844, 390],
  [932, 430],
];

const DESKTOP = [1280, 1440, 1920];

mkdirSync(OUT, { recursive: true });

async function measure(page) {
  return page.evaluate(() => {
    const hero = document.querySelector('[aria-label="Featured collections"]');
    if (!hero) return { ok: false, reason: "hero missing" };
    const hr = hero.getBoundingClientRect();
    const media = [...hero.querySelectorAll("img,video")].find((m) => {
      const r = m.getBoundingClientRect();
      return r.width > 40 && r.height > 20;
    });
    const mr = media?.getBoundingClientRect();
    const ms = media ? getComputedStyle(media) : null;
    const cta = hero.querySelector("a[href]");
    const cr = cta?.getBoundingClientRect();
    const overflowX =
      document.documentElement.scrollWidth > window.innerWidth + 1;
    const naturalW = media?.naturalWidth || media?.videoWidth || 0;
    const naturalH = media?.naturalHeight || media?.videoHeight || 0;
    const ratio = mr && mr.height > 0 ? mr.width / mr.height : 0;
    const naturalRatio = naturalH > 0 ? naturalW / naturalH : 0;
    const matchesIntrinsic =
      naturalRatio > 0 && Math.abs(ratio - naturalRatio) < 0.08;

    return {
      ok: true,
      vw: window.innerWidth,
      vh: window.innerHeight,
      overflowX,
      heroW: Math.round(hr.width),
      heroH: Math.round(hr.height),
      heroWithinViewport: hr.width <= window.innerWidth + 1,
      media: media
        ? {
            tag: media.tagName,
            w: Math.round(mr.width),
            h: Math.round(mr.height),
            fit: ms.objectFit,
            position: ms.position,
            visible: mr.width > 0 && mr.height > 0,
            fullBleed: Math.abs(mr.width - window.innerWidth) <= 2,
            matchesIntrinsic,
            naturalW,
            naturalH,
          }
        : null,
      cta: cr
        ? {
            visible: cr.width > 0 && cr.height > 0,
            inView: cr.top < window.innerHeight && cr.bottom > 0,
          }
        : { visible: false, inView: false, note: "mediaOnly or no CTA" },
    };
  });
}

function assertMobile(result, label) {
  const fails = [];
  if (!result.ok) fails.push(result.reason);
  if (result.overflowX) fails.push("horizontal overflow");
  if (!result.heroWithinViewport) fails.push("hero wider than viewport");
  if (!result.media?.visible) fails.push("media not visible");
  if (result.media && result.media.w === 0) fails.push("media zero width");
  if (result.vw < 768) {
    if (result.media && !result.media.fullBleed) fails.push("media not full width");
    if (result.media?.fit === "cover" && result.media?.position === "absolute") {
      // Desktop cover styles should not win below md
      fails.push("desktop cover styles active on mobile");
    }
  }
  return { label, pass: fails.length === 0, fails, result };
}

function assertDesktop(result, label) {
  const fails = [];
  if (!result.ok) fails.push(result.reason);
  if (result.overflowX) fails.push("horizontal overflow");
  if (!result.media?.visible) fails.push("media not visible");
  // Desktop should keep framed cover strip (~10:3 at lg)
  const aspect = result.heroW / Math.max(result.heroH, 1);
  if (aspect < 2.2) fails.push(`desktop aspect too tall (${aspect.toFixed(2)})`);
  return { label, pass: fails.length === 0, fails, result };
}

const browser = await chromium.launch({ headless: true });
const results = [];
const consoleErrors = [];

async function runViewport(width, height, mobile) {
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile: mobile,
    hasTouch: mobile,
    deviceScaleFactor: 1,
    userAgent: mobile
      ? devices["iPhone 12"].userAgent
      : undefined,
  });
  const page = await context.newPage();
  page.on("pageerror", (err) =>
    consoleErrors.push(`${width}x${height}: ${err.message}`),
  );
  page.on("console", (msg) => {
    if (msg.type() === "error")
      consoleErrors.push(`${width}x${height}: ${msg.text()}`);
  });
  await page.goto(BASE_URL, { waitUntil: "networkidle", timeout: 60000 });
  await page.waitForSelector('[aria-label="Featured collections"]', {
    timeout: 20000,
  });
  await page.waitForTimeout(800);
  const measured = await measure(page);
  const checked = mobile
    ? assertMobile(measured, `${width}x${height}`)
    : assertDesktop(measured, `desktop-${width}`);
  results.push(checked);
  await page.screenshot({
    path: join(OUT, `${checked.label.replace(/[^\w.-]+/g, "_")}.png`),
    fullPage: false,
  });
  await context.close();
  return checked;
}

let failed = 0;
for (const [w, h] of MOBILE) {
  const r = await runViewport(w, h, true);
  console.log(r.pass ? "PASS" : "FAIL", r.label, r.fails.join("; ") || "ok");
  if (!r.pass) failed++;
}
for (const [w, h] of LANDSCAPE) {
  const r = await runViewport(w, h, true);
  console.log(r.pass ? "PASS" : "FAIL", r.label, r.fails.join("; ") || "ok");
  if (!r.pass) failed++;
}
for (const w of DESKTOP) {
  const r = await runViewport(w, 900, false);
  console.log(r.pass ? "PASS" : "FAIL", r.label, r.fails.join("; ") || "ok");
  if (!r.pass) failed++;
}

writeFileSync(
  join(OUT, "results.json"),
  JSON.stringify({ failed, results, consoleErrors }, null, 2),
);
await browser.close();
console.log(`\nSummary: ${results.length - failed}/${results.length} passed`);
console.log(`Artifacts: ${OUT}`);
process.exit(failed ? 1 : 0);
