import { createRequire } from "node:module";
import fs from "node:fs/promises";
import path from "node:path";

const require = createRequire("/tmp/esbuild-install/package.json");
const { chromium } = require("playwright-core");
const outDir = "/tmp/doufu-selftest";
await fs.mkdir(outDir, { recursive: true });

const browser = await chromium.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  args: ["--autoplay-policy=no-user-gesture-required", "--no-sandbox"],
});

function attachLogs(page, bucket) {
  page.on("console", (msg) => {
    if (msg.type() === "error") bucket.push("console: " + msg.text());
  });
  page.on("pageerror", (err) => bucket.push("pageerror: " + err.message));
  page.on("requestfailed", (req) => bucket.push("requestfailed: " + req.url()));
}

async function shot(page, name) {
  await page.screenshot({ path: path.join(outDir, name), fullPage: false });
}

async function tapCanvas(page, x, y) {
  const canvas = page.locator("canvas").first();
  const box = await canvas.boundingBox();
  await page.touchscreen.tap(box.x + x, box.y + y);
}

async function dragCanvas(page, x1, y1, x2, y2) {
  const canvas = page.locator("canvas").first();
  const box = await canvas.boundingBox();
  await page.touchscreen.tap(box.x + x1, box.y + y1).catch(() => undefined);
  await page.mouse.move(box.x + x1, box.y + y1);
  await page.mouse.down();
  await page.mouse.move(box.x + x2, box.y + y2, { steps: 8 });
  await page.mouse.up();
}

const report = { kuaishou: {}, douyin: {} };

// ---------- Kuaishou ----------
{
  const errors = [];
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  attachLogs(page, errors);
  await page.goto("http://127.0.0.1:8765/index.html", { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  await shot(page, "ks-01-title.png");
  const state = async () => page.evaluate(() => globalThis.__doufu?.screen?.() || "missing");
  report.kuaishou.title = await state();

  // tap easy: kuaishou preview is 414x896 centered; use canvas box fractions
  const canvas = page.locator("canvas").first();
  const box = await canvas.boundingBox();
  const tap = async (fx, fy) => page.touchscreen.tap(box.x + box.width * fx, box.y + box.height * fy);
  await tap(0.32, 0.82);
  await page.waitForTimeout(800);
  report.kuaishou.afterEasy = await state();
  await shot(page, "ks-02-easy.png");

  // skip tutorial if present
  await tap(0.5, 0.42);
  await page.waitForTimeout(300);
  await tap(0.5, 0.4);

  // drag
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.72);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.28, box.y + box.height * 0.72, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(200);

  // jump button
  await tap(0.86, 0.86);
  await page.waitForTimeout(300);

  // pause
  await tap(0.9, 0.16);
  await page.waitForTimeout(400);
  report.kuaishou.pause = await state();
  await shot(page, "ks-03-pause.png");

  // resume
  await tap(0.5, 0.48);
  await page.waitForTimeout(500);
  report.kuaishou.afterResume = await state();
  await shot(page, "ks-04-resume.png");

  // background
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForTimeout(300);
  report.kuaishou.hidden = await state();
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    document.dispatchEvent(new Event("visibilitychange"));
  });

  // wait toward result or keep playing then force fail by waiting
  await page.waitForTimeout(2000);
  await shot(page, "ks-05-play.png");

  // hard mode from title if still playing, quit via pause
  if ((await state()) === "play" || (await state()) === "pause") {
    if ((await state()) === "play") await tap(0.9, 0.16);
    await page.waitForTimeout(300);
    await tap(0.62, 0.52);
    await page.waitForTimeout(500);
  }
  report.kuaishou.afterQuit = await state();
  await tap(0.68, 0.82);
  await page.waitForTimeout(800);
  report.kuaishou.hard = await state();
  await shot(page, "ks-06-hard.png");

  const audioOk = await page.evaluate(async () => {
    const names = ["bgm-easy-p0-b0.mp3", "jump.mp3", "cut.mp3", "win.mp3"];
    const out = {};
    for (const name of names) {
      const res = await fetch("res/Audio/" + name);
      out[name] = res.ok ? (await res.arrayBuffer()).byteLength : 0;
    }
    return out;
  });
  report.kuaishou.audio = audioOk;
  report.kuaishou.errors = errors;
  await context.close();
}

// ---------- Douyin ----------
{
  const errors = [];
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  attachLogs(page, errors);
  await page.goto("http://127.0.0.1:8766/index.html", { waitUntil: "networkidle" });
  await page.waitForTimeout(1800);
  await shot(page, "dy-01-feed.png");
  const canvas = page.locator("canvas").first();
  const box = await canvas.boundingBox();
  const tap = async (fx, fy) => page.touchscreen.tap(box.x + box.width * fx, box.y + box.height * fy);

  // Feed drag should not start a run
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.6);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.6, { steps: 8 });
  await page.mouse.up();
  await shot(page, "dy-02-feed-after-drag.png");

  // enter detail
  await tap(0.5, 0.74);
  await page.waitForTimeout(1000);
  await shot(page, "dy-03-detail-title.png");

  await tap(0.32, 0.82);
  await page.waitForTimeout(800);
  await shot(page, "dy-04-easy.png");
  await tap(0.5, 0.4);
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.72);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.72, { steps: 10 });
  await page.mouse.up();
  await tap(0.86, 0.86);
  await tap(0.9, 0.14);
  await page.waitForTimeout(400);
  await shot(page, "dy-05-pause.png");
  await tap(0.5, 0.48);
  await page.waitForTimeout(400);
  await shot(page, "dy-06-resume.png");

  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForTimeout(200);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    document.dispatchEvent(new Event("visibilitychange"));
  });

  // back to feed via lifecycle if available
  await page.evaluate(() => globalThis.dy?.exitDetail?.());
  await page.waitForTimeout(600);
  await shot(page, "dy-07-back-feed.png");

  // cold detail
  await page.goto("http://127.0.0.1:8766/index.html?scene=detail", { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  await shot(page, "dy-08-detail-cold.png");
  const box2 = await page.locator("canvas").first().boundingBox();
  await page.touchscreen.tap(box2.x + box2.width * 0.68, box2.y + box2.height * 0.82);
  await page.waitForTimeout(800);
  await shot(page, "dy-09-hard.png");

  const audioOk = await page.evaluate(async () => {
    const names = ["bgm-easy-p0-b0.mp3", "jump.mp3", "cut.mp3", "win.mp3"];
    const out = {};
    for (const name of names) {
      const res = await fetch("assets/audio/" + name);
      out[name] = res.ok ? (await res.arrayBuffer()).byteLength : 0;
    }
    return out;
  });
  report.douyin.audio = audioOk;
  report.douyin.errors = errors;
  await context.close();
}

await browser.close();
await fs.writeFile(path.join(outDir, "report.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
