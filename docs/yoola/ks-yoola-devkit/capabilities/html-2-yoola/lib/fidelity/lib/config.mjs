import {defaultComparison,visualLimit} from './visual-policy.mjs';
import fs from "node:fs/promises";
import path from "node:path";

function number(value, fallback, min, max, name) {
  const n = value ?? fallback;
  if (!Number.isFinite(n) || n < min || n > max)
    throw new Error(`${name} 必须在 ${min}～${max} 之间`);
  return n;
}
export async function loadConfig(filename) {
  const absolute = path.resolve(filename);
  const raw = JSON.parse(await fs.readFile(absolute, "utf8"));
  const viewport = {
    width: number(raw.viewport?.width, 390, 100, 2000, "width"),
    height: number(raw.viewport?.height, 844, 100, 2000, "height"),
    deviceScaleFactor: number(
      raw.viewport?.deviceScaleFactor,
      1,
      1,
      3,
      "deviceScaleFactor",
    ),
    isMobile: raw.viewport?.isMobile !== false,
  };
  if (!Number.isInteger(viewport.width) || !Number.isInteger(viewport.height))
    throw new Error("视口宽高必须是整数");
  const sides = {};
  for (const name of ["reference", "candidate"]) {
    const side = raw[name];
    if (!side?.root || !side.entry)
      throw new Error(`缺少 ${name}.root / entry`);
    const root = await fs.realpath(
      path.resolve(path.dirname(absolute), side.root),
    );
    const entry = new URL(side.entry, "http://local/");
    if (entry.origin !== "http://local")
      throw new Error("entry 必须是 root 内的相对 HTML 路径");
    const entryPath = await safeFile(root, decodeURIComponent(entry.pathname));
    if (!entryPath || !entryPath.endsWith(".html"))
      throw new Error(`${name} 入口不存在或不是 HTML`);
    sides[name] = {
      ...side,
      root,
      entry: entry.pathname.slice(1) + entry.search,
    };
  }
  if (raw.visualProfile !== undefined && raw.comparison?.profile !== undefined &&
      raw.visualProfile !== raw.comparison.profile) throw Error('Conflicting visual profiles');
  const profile = raw.comparison?.profile ?? raw.visualProfile;
  if (profile !== undefined) visualLimit(profile);
  const comparison = {
    ...(profile !== undefined ? {profile} : {}),
    threshold: number(raw.comparison?.threshold, defaultComparison.threshold, 0, 1, "threshold"),
    maxDiffRatio: number(
      raw.comparison?.maxDiffRatio,
      profile === undefined ? defaultComparison.maxDiffRatio : visualLimit(profile),
      0,
      1,
      "maxDiffRatio",
    ),
    includeAA: raw.comparison?.includeAA === true,
    ignore: raw.comparison?.ignore ?? [],
    regions: raw.comparison?.regions ?? [],
  };
  if (profile === 'strict' && (comparison.maxDiffRatio !== visualLimit('strict') ||
      comparison.threshold !== defaultComparison.threshold || comparison.includeAA ||
      !Array.isArray(comparison.ignore) || comparison.ignore.length)) {
    throw Error('Strict comparison requires 0.005, threshold 0.12, includeAA false and no masks');
  }
  for (const rect of [...comparison.ignore, ...comparison.regions]) {
    for (const key of ["x", "y", "width", "height"]) {
      if (!Number.isFinite(rect[key])) throw new Error(`区域缺少有效的 ${key}`);
    }
    if (
      rect.x < 0 ||
      rect.y < 0 ||
      rect.width <= 0 ||
      rect.height <= 0 ||
      rect.x + rect.width > viewport.width ||
      rect.y + rect.height > viewport.height
    )
      throw new Error("对比区域必须在 CSS 视口范围内");
  }
  for(const area of comparison.regions){
    if(area.maxDiffRatio!==undefined)number(area.maxDiffRatio,comparison.maxDiffRatio,0,comparison.maxDiffRatio,'区域像素上限');
  }
  const clock = raw.clock ?? "controlled";
  if (!["controlled", "realtime"].includes(clock))
    throw new Error("clock 只支持 controlled / realtime");
  const epoch = raw.epoch ?? "2026-12-10T04:00:00.000Z";
  if (!Number.isFinite(Date.parse(epoch))) throw new Error("epoch 无效");
  return {
    ...raw,
    ...sides,
    filename: absolute,
    viewport,
    comparison,
    clock,
    epoch,
    seed: number(raw.seed, 4553, 0, 4294967295, "seed"),
    bootMs: number(raw.bootMs, 300, 0, 30000, "bootMs"),
    afterActionMs: number(raw.afterActionMs, 80, 0, 10000, "afterActionMs"),
    fixtureSettleMs: number(raw.fixtureSettleMs,320,0,30000,'fixtureSettleMs'),
    network: { allowedHosts: [], fixtures: {}, ...raw.network },
  };
}

export async function safeFile(root, requestPath) {
  try {
    if (requestPath.includes("\0") || requestPath.includes("\\")) return null;
    const resolved = await fs.realpath(
      path.resolve(
        root,
        "." + (requestPath.startsWith("/") ? requestPath : "/" + requestPath),
      ),
    );
    if (resolved !== root && !resolved.startsWith(root + path.sep)) return null;
    if ((await fs.stat(resolved)).isFile()) return resolved;
  } catch {}
  return null;
}

export function validateFlow(flow, config) {
  if (flow?.version !== 1 || !Array.isArray(flow.steps))
    throw new Error("需要 version: 1 和 steps 数组");
  if (flow.steps.length > 3000) throw new Error("操作最多 3000 步");
  if (
    flow.viewport?.width !== config.viewport.width ||
    flow.viewport?.height !== config.viewport.height
  )
    throw new Error("回放视口与配置不同；请按该视口重新录制，禁止自动拉伸坐标");
  if(flow.timing?.afterActionMs!==undefined)number(flow.timing.afterActionMs,undefined,0,10000,'timing.afterActionMs');
  let touching=false;
  flow.steps.forEach((step) => {validateStep(step, config);touching=validateTouchSequence(step,touching);});
  return flow;
}

// A recording may intentionally end while held, for a pressed-state capture.
export function validateTouchSequence(step, touching) {
  if(step.type==='touch'){
    if(step.phase==='start'){
      if(touching)throw new Error('touch.start 前需要结束或取消上一次触摸');
      return true;
    }
    if(!touching)throw new Error('touch.move/end/cancel 前需要 touch.start');
    return !['end','cancel'].includes(step.phase);
  }
  if(touching&&['tap','drag','reload'].includes(step.type))throw new Error('进行中的 touch 不能混入 tap/drag');
  return touching;
}

export function validateStep(step, config) {
  if (
    !step ||
    !["tap", "touch", "drag", "wheel", "press", "text", "wait", "reload", "checkpoint"].includes(
      step.type,
    )
  )
    throw new Error("不支持的操作类型");
  const point = (p) => {
    number(p.x, undefined, 0, config.viewport.width - 0.001, "x");
    number(p.y, undefined, 0, config.viewport.height - 0.001, "y");
  };
  if (["tap", "touch", "wheel"].includes(step.type)) point(step);
  if(step.type==='touch'&&!['start','move','end','cancel'].includes(step.phase))throw new Error("touch.phase 需要 start / move / end / cancel");
  if (step.type === "drag") {
    if (
      !Array.isArray(step.points) ||
      step.points.length < 2 ||
      step.points.length > 500
    )
      throw new Error("拖拽需要 2～500 个采样点");
    step.points.forEach((p) => {
      point(p);
      number(p.dt, 16, 0, 30000, "dt");
    });
    if (step.points.slice(1).reduce((sum, p) => sum + (p.dt ?? 16), 0) > 30000)
      throw new Error("单次拖拽/长按不能超过 30 秒");
  }
  if (
    ["tap", "drag"].includes(step.type) &&
    step.input &&
    !["mouse", "touch"].includes(step.input)
  )
    throw new Error("input 只支持 mouse / touch");
  if (step.type === "wait") number(step.ms, undefined, 0, 30000, "wait.ms");
  if (step.type === "wheel") {
    number(step.deltaY, undefined, -5000, 5000, "deltaY");
    number(step.deltaX, 0, -5000, 5000, "deltaX");
  }
  if (
    step.type === "press" &&
    (typeof step.key !== "string" || step.key.length > 80)
  )
    throw new Error("无效的按键");
  if (
    step.type === "text" &&
    (typeof step.text !== "string" || step.text.length > 10000)
  )
    throw new Error("无效的输入文本");
  if (
    step.type === "checkpoint" &&
    (typeof step.name !== "string" ||
      !step.name.trim() ||
      step.name.length > 100)
  )
    throw new Error("检查点名称需要 1～100 个字符");
}
