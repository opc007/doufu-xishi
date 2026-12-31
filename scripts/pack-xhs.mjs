import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist-xhs");
const outDir = join(root, "packages");
const zipPath = join(outDir, "doufu-xishi-xhs.zip");

const ALLOWED = new Set([".html", ".css", ".js", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".woff", ".woff2", ".json"]);

function walk(dir, files = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, files);
    else files.push(path);
  }
  return files;
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

const nestedIndex = join(dist, "xhs", "index.html");
if (existsSync(nestedIndex)) {
  writeFileSync(join(dist, "index.html"), readFileSync(nestedIndex));
  rmSync(join(dist, "xhs"), { recursive: true, force: true });
}

if (!existsSync(join(dist, "index.html"))) fail("dist-xhs/index.html is missing");

for (const file of ["og.jpg", "fonts/OFL.txt"]) {
  const path = join(dist, file);
  if (existsSync(path)) rmSync(path);
}

let html = readFileSync(join(dist, "index.html"), "utf8");
html = html
  .replace(/\stype="module"/g, "")
  .replace(/\scrossorigin(?:="[^"]*")?/g, "")
  .replace(/href="\/favicon\.svg"/g, 'href="./favicon.svg"')
  .replace(/src="\/assets\//g, 'src="./assets/')
  .replace(/src="\.\.\/assets\//g, 'src="./assets/')
  .replace(/href="\/style\.css"/g, 'href="./style.css"')
  .replace(/href="\/assets\//g, 'href="./assets/');
if (!/script[^>]+src="\.\/assets\/game\.js"/.test(html) && !/script[^>]+src="\.\/game\.js"/.test(html)) {
  html = html.replace(/<script[^>]*src="[^"]+"[^>]*><\/script>/, '<script defer src="./assets/game.js"></script>');
}
if (!/\sdefer[\s>]/.test(html)) {
  html = html.replace("<script ", "<script defer ");
}
if (!html.includes('href="./style.css"') && existsSync(join(dist, "style.css"))) {
  html = html.replace("</head>", '    <link rel="stylesheet" href="./style.css" />\n  </head>');
}
if (/type="module"|<script(?![^>]*src=)/.test(html)) fail("index.html still has a module or inline script");
writeFileSync(join(dist, "index.html"), html);

for (const file of walk(dist)) {
  if (!file.endsWith(".css") && !file.endsWith(".js") && !file.endsWith(".html")) continue;
  let text = readFileSync(file, "utf8");
  const next = text
    .replace(/url\(\/fonts\//g, "url(./fonts/")
    .replace(/url\(\/art\//g, "url(./art/")
    .replace(/url\("\/fonts\//g, 'url("./fonts/')
    .replace(/url\("\/art\//g, 'url("./art/')
    .replace(/url\('\/fonts\//g, "url('./fonts/")
    .replace(/url\('\/art\//g, "url('./art/");
  if (next !== text) writeFileSync(file, next);
}

const files = walk(dist);
const htmlCount = files.filter((file) => file.endsWith("index.html")).length;
if (htmlCount !== 1) fail(`expected one index.html, found ${htmlCount}`);

let unpacked = 0;
for (const file of files) {
  const rel = relative(dist, file).replaceAll("\\", "/");
  unpacked += statSync(file).size;
  const ext = rel.slice(rel.lastIndexOf("."));
  if (!ALLOWED.has(ext)) fail(`disallowed file in package: ${rel}`);
  if (rel.includes("..") || rel.startsWith("/")) fail(`bad path: ${rel}`);
}

const js = readFileSync(join(dist, "assets/game.js"), "utf8");
for (const needle of ["localStorage", "doufu-xishi.apps.grok.bot", ".download=", ".download =", "type=\"module\""]) {
  if (js.includes(needle)) fail(`XHS bundle still contains ${needle}`);
}
if (/\?\.[A-Za-z_$[]/.test(js) || js.includes("??")) fail("XHS bundle still has syntax newer than Chrome 61");
if (js.includes("qrcode") || js.includes("QRCode")) fail("XHS bundle still includes the QR library");

mkdirSync(outDir, { recursive: true });
if (existsSync(zipPath)) rmSync(zipPath);
execFileSync("zip", ["-r", zipPath, ".", "-x", ".DS_Store", "*/.DS_Store"], { cwd: dist, stdio: "inherit" });

const zipBytes = statSync(zipPath).size;
if (zipBytes <= 0 || zipBytes > 10 * 1024 * 1024) fail(`zip size ${zipBytes} is outside 1..10MiB`);
if (unpacked > 30 * 1024 * 1024) fail(`unpacked size ${unpacked} exceeds 30MiB`);
if (files.length > 2000) fail(`too many zip entries: ${files.length}`);

execFileSync("unzip", ["-t", zipPath], { stdio: "inherit" });
const listing = execFileSync("unzip", ["-Z1", zipPath], { encoding: "utf8" }).trim().split("\n");
if (!listing.includes("index.html")) fail("zip root is missing index.html");
if (listing.some((name) => name.startsWith("/") || name.split("/").includes(".."))) fail("zip has absolute or parent paths");

const sha = createHash("sha256").update(readFileSync(zipPath)).digest("hex");
const report = {
  zip: "packages/doufu-xishi-xhs.zip",
  zipBytes,
  unpackedBytes: unpacked,
  files: listing.length,
  sha256: sha,
};
writeFileSync(join(outDir, "doufu-xishi-xhs.json"), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
