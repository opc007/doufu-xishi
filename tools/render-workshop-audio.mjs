#!/usr/bin/env node
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outWav = path.join(root, "shared-audio", "wav");
const outMp3Ks = path.join(root, "kuaishou", "project", "package", "res", "Audio");
const outMp3Dy = path.join(root, "douyin", "assets", "audio");
const harnessDir = path.join(root, "tools");

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: "inherit" });
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(cmd + " " + code))));
  });
}

async function bundleAudio() {
  const require = createRequire("/tmp/esbuild-install/package.json");
  const esbuild = require("esbuild");
  await esbuild.build({
    entryPoints: [path.join(root, "src", "audio.ts")],
    outfile: path.join(harnessDir, "audio.js"),
    bundle: true,
    format: "esm",
    platform: "browser",
  });
}

function serve() {
  const mime = { ".html": "text/html", ".js": "text/javascript" };
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    const file = path.join(harnessDir, url.pathname === "/" ? "audio-harness.html" : url.pathname.slice(1));
    try {
      const body = await fs.readFile(file);
      res.writeHead(200, { "content-type": mime[path.extname(file)] || "application/octet-stream" });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end("missing " + url.pathname);
    }
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

function wavFromBufferChannels(sampleRate, channels) {
  const samples = channels[0].length;
  const nch = channels.length;
  const bytes = Buffer.alloc(44 + samples * nch * 2);
  bytes.write("RIFF", 0);
  bytes.writeUInt32LE(36 + samples * nch * 2, 4);
  bytes.write("WAVE", 8);
  bytes.write("fmt ", 12);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(nch, 22);
  bytes.writeUInt32LE(sampleRate, 24);
  bytes.writeUInt32LE(sampleRate * nch * 2, 28);
  bytes.writeUInt16LE(nch * 2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write("data", 36);
  bytes.writeUInt32LE(samples * nch * 2, 40);
  let offset = 44;
  for (let i = 0; i < samples; i += 1) {
    for (let c = 0; c < nch; c += 1) {
      const v = Math.max(-1, Math.min(1, channels[c][i]));
      bytes.writeInt16LE(Math.round(v * (v < 0 ? 32768 : 32767)), offset);
      offset += 2;
    }
  }
  return bytes;
}

async function main() {
  await fs.mkdir(outWav, { recursive: true });
  await fs.mkdir(outMp3Ks, { recursive: true });
  await fs.mkdir(outMp3Dy, { recursive: true });
  await bundleAudio();
  const server = await serve();
  const { port } = server.address();
  const require = createRequire("/tmp/esbuild-install/package.json");
  const { chromium } = require("playwright-core");
  const browser = await chromium.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: true,
    args: ["--autoplay-policy=no-user-gesture-required", "--no-sandbox"],
  });
  try {
    const page = await browser.newPage();
    page.on("console", (msg) => console.log("[page]", msg.text()));
    page.on("pageerror", (err) => console.error("[pageerror]", err));
    await page.goto(`http://127.0.0.1:${port}/audio-harness.html`, { waitUntil: "networkidle" });
    const names = await page.evaluate(async () => {
      const jobs = await window.exportAudioBank();
      window.__jobs = jobs.map((job) => ({
        name: job.name,
        sampleRate: job.buffer.sampleRate,
        channels: Array.from({ length: job.buffer.numberOfChannels }, (_, i) => Array.from(job.buffer.getChannelData(i))),
      }));
      return window.__jobs.map((job) => job.name);
    });
    for (const name of names) {
      const payload = await page.evaluate((n) => window.__jobs.find((job) => job.name === n), name);
      const wavPath = path.join(outWav, `${name}.wav`);
      await fs.writeFile(wavPath, wavFromBufferChannels(payload.sampleRate, payload.channels));
      const isBgm = name.startsWith("bgm-");
      for (const destDir of [outMp3Ks, outMp3Dy]) {
        await run("ffmpeg", [
          "-y",
          "-i",
          wavPath,
          "-ar",
          "44100",
          "-ac",
          isBgm ? "2" : "1",
          "-b:a",
          isBgm ? "128k" : "96k",
          path.join(destDir, `${name}.mp3`),
        ]);
      }
      console.log("wrote", name);
    }
    await fs.writeFile(
      path.join(root, "shared-audio", "manifest.json"),
      JSON.stringify({ generatedFrom: "src/audio.ts", sampleRate: 44100, files: names }, null, 2),
    );
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
