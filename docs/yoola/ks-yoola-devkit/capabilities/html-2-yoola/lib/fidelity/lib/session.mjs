import {createHash} from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { chromium } from "playwright";
import { validateStep, validateFlow, validateTouchSequence } from "./config.mjs";
import { comparePNGs } from "./compare.mjs";
import { writeReport } from "./report.mjs";
import { captureLayout } from "./layout.mjs";
import {armReferenceMotion,sampleReferenceMotion} from './motion.mjs';
import {fingerprintBuild} from './fingerprint.mjs';

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const SIDES = ["reference", "candidate"];
function bootstrap({ seed, storage, controlled, epoch }) {
  // Force the installed clock to initialize before application scripts run.
  Date.now();
  let value = seed >>> 0;
  Math.random = () => {
    value += 0x6d2b79f5;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (const [key, item] of Object.entries(storage ?? {}))
    localStorage.setItem(
      key,
      typeof item === "string" ? item : JSON.stringify(item),
    );
  // Durable browser I/O advances on wall time while the deterministic clock
  // is paused. Wait for its real completion on both sides before the next
  // controlled frame, without mocking records or changing saved timestamps.
  const io={pending:0};window.__fidelityIO=io;
  const track=(object,events)=>{io.pending++;let done=false;const end=()=>{if(!done){done=true;io.pending--;}};for(const name of events)object.addEventListener(name,end,{once:true});return object;};
  if(window.indexedDB&&window.IDBDatabase){
    const open=indexedDB.open.bind(indexedDB),transaction=IDBDatabase.prototype.transaction;
    indexedDB.open=(...args)=>track(open(...args),['success','error']);
    IDBDatabase.prototype.transaction=function(...args){return track(transaction.apply(this,args),['complete','abort']);};
  }
  window.__fidelityInitialStorage = storage ?? {};
  window.__labContexts = [];
  const original = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...args) {
    const result = original.call(this, type, ...args);
    if (result && !window.__labContexts.includes(type))
      window.__labContexts.push(type);
    return result;
  };
}

export class FidelitySession {
  constructor({ origin, contentOrigins, artifactsDir, chromiumOptions = {} }) {
    this.origin = origin;
    this.contentOrigins = contentOrigins;
    this.artifactsDir = artifactsDir;
    this.chromiumOptions = chromiumOptions;
    this.queue = Promise.resolve();
    this.pages = {};
    this.contexts = [];
  }
  exclusive(fn) {
    const next = this.queue.then(fn);
    this.queue = next.catch(() => {});
    return next;
  }
  async start(config) {
    await this.closeContexts();
    if (!this.browser) {
      try {
        const launchOptions = {
          headless: true,
          chromiumSandbox: true,
          ...this.chromiumOptions,
        };
        if (!launchOptions.channel && !launchOptions.executablePath) {
          try {
            await fs.access(chromium.executablePath());
          } catch {
            launchOptions.channel = "chrome";
          }
        }
        this.browser = await chromium.launch(launchOptions);
      } catch (error) {
        throw new Error(
          `Chromium 启动失败。先执行 npx playwright install chromium，或设置 LAB_BROWSER_CHANNEL=chrome 使用本机 Chrome。${error.message}`,
        );
      }
    }
    this.config = config;
    this.candidateBuild=await fingerprintBuild(config.candidate.root);
    this.runId =
      new Date().toISOString().replace(/[:.]/g, "-") +
      "-" +
      Math.random().toString(36).slice(2, 7);
    this.outputDir = path.join(this.artifactsDir, this.runId);
    await fs.mkdir(this.outputDir, { recursive: true });
    this.steps = [];
    this.touching = false;
    this.checkpoints = [];
    this.diagnostics = { reference: [], candidate: [] };
    this.elapsedMs = 0;
    this.failed = false;
    try {
      await Promise.all(SIDES.map((side) => this.createPage(side)));
      if(config.motionSampling){config.screenshotAnimations='allow';await armReferenceMotion(this.pages.reference.page);}
      // IndexedDB/network startup is asynchronous even when JS time is paused.
      // Some existing pages must finish that phase before advancing test timers.
      if (config.readyBeforeBoot) await this.waitSelectors();
      await this.advance(config.bootMs);
      await Promise.all(
        SIDES.map(async (side) => {
          const page = this.pages[side].page;
          if (config[side].ready)
            await page
              .locator(config[side].ready)
              .first()
              .waitFor({ state: "attached", timeout: 10000 });
          let timeout;
          try {
            await Promise.race([
              page.evaluate(() => document.fonts.ready.then(() => true)),
              new Promise((_, reject) => {
                timeout = setTimeout(
                  () => reject(new Error(`${side} 字体加载超时`)),
                  10000,
                );
              }),
            ]);
          } finally {
            clearTimeout(timeout);
          }
          const readyDeadline = Date.now() + 10000;
          while (
            await page.evaluate(() => window.__fidelity?.ready === false)
          ) {
            if (Date.now() >= readyDeadline)
              throw new Error(
                `${side} __fidelity.ready 持续为 false；增加 bootMs 或完善资源就绪钩子`,
              );
            await delay(25);
          }
        }),
      );
      if(config.fixture){
        const fixture=JSON.parse(await fs.readFile(path.resolve(path.dirname(config.filename),config.fixture),'utf8'));
        await Promise.all(SIDES.map(side=>this.pages[side].page.evaluate(f=>{if(typeof window.__fidelity?.prepare!=='function')throw Error('Configured fixture needs a real __fidelity.prepare hook');return window.__fidelity.prepare(f);},fixture)));
        await this.advance(config.fixtureSettleMs??320);
      }
      await this.saveReport();
      return this.status();
    } catch (error) {
      const diagnosticFile = path.join(this.outputDir, "startup-error.json");
      await fs.writeFile(
        diagnosticFile,
        JSON.stringify(
          { error: error.message, config, diagnostics: this.diagnostics },
          null,
          2,
        ),
      );
      await Promise.allSettled(
        Object.entries(this.pages).map(([side, { page }]) =>
          page.screenshot({
            path: path.join(this.outputDir, `startup-${side}.png`),
            timeout: 2000,
            animations: "disabled",
          }),
        ),
      );
      await this.closeContexts();
      this.config = null;
      throw new Error(`${error.message}\n启动诊断：${diagnosticFile}`, {
        cause: error,
      });
    }
  }
  async waitSelectors() {
    await Promise.all(
      SIDES.map((side) =>
        this.config[side].ready
          ? this.pages[side].page
              .locator(this.config[side].ready)
              .first()
              .waitFor({ state: "attached", timeout: 15000 })
          : Promise.resolve(),
      ),
    );
  }
  log(side, kind, message) {
    if (this.diagnostics[side].length < 250)
      this.diagnostics[side].push({
        kind,
        message: String(message).slice(0, 2000),
      });
  }
  async createPage(side) {
    const config = this.config,
      viewport = config.viewport;
    const context = await this.browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      deviceScaleFactor: viewport.deviceScaleFactor,
      isMobile: viewport.isMobile,
      hasTouch: true,
      locale: "zh-CN",
      timezoneId: "Asia/Shanghai",
      colorScheme: "light",
      reducedMotion: config.reducedMotion ?? "reduce",
      serviceWorkers: "block",
      acceptDownloads: false,
    });
    this.contexts.push(context);
    await context.routeWebSocket("**/*", (socket) => {
      this.log(side, "blocked", "WebSocket: " + socket.url());
      socket.close();
    });
    await context.route("**/*", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const fixture = config.network.fixtures?.[url.href];
      if (fixture) {
        const filename = path.resolve(path.dirname(config.filename), fixture);
        await route.fulfill({ path: filename });
        return;
      }
      const ownLocal = url.origin === this.contentOrigins[side];
      const external =
        url.protocol === "https:" &&
        config.network.allowedHosts.includes(url.hostname) &&
        !request.isNavigationRequest();
      if (
        (ownLocal && ["GET", "HEAD"].includes(request.method())) ||
        (external && ["GET", "HEAD"].includes(request.method())) ||
        ["data:", "blob:"].includes(url.protocol)
      )
        await route.continue();
      else {
        this.log(side, "blocked", request.method() + " " + url.href);
        await route.abort("blockedbyclient");
      }
    });

    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on("pageerror", (error) =>
      this.log(side, "pageerror", error.stack || error.message),
    );
    page.on("console", (message) => {
      if (["error", "warning"].includes(message.type()))
        this.log(side, message.type(), message.text());
    });
    page.on("requestfailed", (request) =>
      this.log(
        side,
        "requestfailed",
        `${request.url()} ${request.failure()?.errorText}`,
      ),
    );
    page.on("response", (response) => {
      if (response.status() >= 400)
        this.log(side, "http", `${response.status()} ${response.url()}`);
    });
    page.on("dialog", async (dialog) => {
      this.log(side, "dialog", `${dialog.type()}: ${dialog.message()}`);
      await dialog.dismiss();
    });
    context.on("page", (popup) => {
      if (popup !== page) {
        this.log(side, "blocked", "阻止弹出窗口");
        popup.close().catch(() => {});
      }
    });
    if (config.clock === "controlled") {
      await page.clock.install({ time: Date.parse(config.epoch) });
      await page.clock.pauseAt(Date.parse(config.epoch));
      // Register after the clock's own document initializer, which otherwise
      // replaces performance.now during navigation and loses the shared origin.
      await page.addInitScript(epoch=>{
        const now=()=>Date.now()-epoch;
        Object.defineProperty(performance,'now',{value:now,configurable:true});
        // The clock's private RAF origin is page-local even after timestamp
        // normalization. Use one test-only grid for dispatch as well.
        window.requestAnimationFrame=fn=>setTimeout(()=>fn(now()),16-(now()%16));
        window.cancelAnimationFrame=id=>clearTimeout(id);
      },Date.parse(config.epoch));
    } else await page.clock.setSystemTime(new Date(config.epoch));
    const cdp=await context.newCDPSession(page),bootstrapArgs={seed:config.seed,storage:config[side].storage??{}};
    await cdp.send('Page.enable');
    const initialScript=await cdp.send('Page.addScriptToEvaluateOnNewDocument',{source:'('+bootstrap.toString()+')('+JSON.stringify(bootstrapArgs)+');'});
    this.pages[side] = { page, cdp };
    await page.goto(`${this.contentOrigins[side]}/${config[side].entry}`, {
      waitUntil: "load",
      timeout: 25000,
    });
    await cdp.send('Page.removeScriptToEvaluateOnNewDocument',{identifier:initialScript.identifier});
    await cdp.send('Page.addScriptToEvaluateOnNewDocument',{source:'('+bootstrap.toString()+')('+JSON.stringify({seed:config.seed,storage:{}})+');'});
    if(config.clock==='controlled'){
      const offset=await page.evaluate(epoch=>performance.now()-(Date.now()-epoch),Date.parse(config.epoch));
      if(Math.abs(offset)>1e-6)throw Error('Controlled clock origin did not normalize: '+side+' '+offset+'ms');
    }
  }
  async reload(){
    await Promise.all(SIDES.map(side=>this.pages[side].page.reload({waitUntil:'load',timeout:25000})));
    if(this.config.motionSampling)await armReferenceMotion(this.pages.reference.page);
    if(this.config.readyBeforeBoot)await this.waitSelectors();
    await this.advance(this.config.bootMs);
    await this.waitSelectors();
    const deadline=Date.now()+10000;
    while((await Promise.all(SIDES.map(side=>this.pages[side].page.evaluate(()=>window.__fidelity?.ready===false)))).some(Boolean)){if(Date.now()>deadline)throw Error('Reload did not reach real game readiness');await delay(25);}
    await this.settleAssets();
    // Saved storage and the current business state are read by the actual app.
    // The initial fixture/prepare hook is deliberately not applied again.
  }
  async settlePendingIO(){
    if(this.config.clock!=='controlled')return;
    const deadline=Date.now()+10000;
    for(let quiet=0;quiet<2;){
      const pending=await Promise.all(SIDES.map(side=>this.pages[side].page.evaluate(()=>window.__fidelityIO?.pending??0)));
      if(pending.every(n=>n===0)){quiet++;continue;}
      quiet=0;if(Date.now()>deadline)throw Error('Actual IndexedDB I/O did not settle before controlled frame');await delay(5);
    }
  }
  async advance(ms) {
    await this.settlePendingIO();
    if (!ms) return;
    if(this.config.clock==='controlled'&&this.config.motionSampling){
      let remaining=ms;
      while(remaining>0){await this.settlePendingIO();const step=Math.min(16,remaining);await Promise.all(SIDES.map(side=>this.pages[side].page.clock.runFor(step)));remaining-=step;await sampleReferenceMotion(this.pages.reference.page);}
      await this.pages.candidate.page.evaluate(()=>window.__canvasFull?.draw());this.elapsedMs+=ms;return;
    }
    if (this.config.clock === "controlled")
      await Promise.all(
        SIDES.map((side) => this.pages[side].page.clock.runFor(ms)),
      );
    else await delay(ms);
    this.elapsedMs += ms;
  }
  async settleAssets() {
    if (!this.config.settleAssets) return;
    await Promise.all(
      SIDES.map(async (side) => {
        let timer;
        try {
          await Promise.race([
            this.pages[side].page.evaluate(async () => {
              await window.__fidelity?.settle?.();
              await document.fonts.ready;
              const urls = new Set();
              for (const el of document.querySelectorAll("body *")) {
                const r = el.getBoundingClientRect();
                if (
                  !r.width ||
                  !r.height ||
                  r.right <= 0 ||
                  r.bottom <= 0 ||
                  r.left >= innerWidth ||
                  r.top >= innerHeight
                )
                  continue;
                if (
                  el.checkVisibility &&
                  !el.checkVisibility({
                    visibilityProperty: true,
                    opacityProperty: true,
                  })
                )
                  continue;
                if (el.tagName === "IMG" && el.currentSrc)
                  urls.add(el.currentSrc);
                for (const pseudo of [null, "::before", "::after"])
                  for (const m of getComputedStyle(
                    el,
                    pseudo,
                  ).backgroundImage.matchAll(/url\(["']?([^"')]+)["']?\)/g))
                    urls.add(m[1]);
              }
              await Promise.all(
                [...urls].map(
                  (src) =>
                    new Promise((resolve, reject) => {
                      const image = new Image();
                      image.onload = () => image.decode().then(resolve, reject);
                      image.onerror = () =>
                        reject(new Error("资源无法加载: " + src));
                      image.src = src;
                    }),
                ),
              );
              await document.fonts.ready;
            }),
            new Promise((_, reject) => {
              timer = setTimeout(
                () => reject(new Error(`${side} 可见资源等待超时`)),
                15000,
              );
            }),
          ]);
        } finally {
          clearTimeout(timer);
        }
      }),
    );
    // CSS background image upload/compositing can trail load/decode. This is wall
    // time only: the two application clocks remain paused at exactly the same tick.
    await delay(250);
  }
  async perform(step, record = true) {
    if (!this.config) throw new Error("先载入一组页面");
    if (this.failed)
      throw new Error(
        "上一操作只执行了一部分；请重置后回放，避免在不同状态上继续",
      );
    validateStep(step, this.config);
    const touching=validateTouchSequence(step,this.touching);
    if (step.type === "checkpoint" && this.checkpoints.length >= 100)
      throw new Error("每次会话最多 100 个检查点");
    try {
      if (step.type === "wait") await this.advance(step.ms);
      else if(step.type==='reload')await this.reload();
      else if (step.type !== "checkpoint") {
        if (step.type === "drag") await this.drag(step);
        else if(step.type==='touch')await this.touch(step);
        else
          await Promise.all(
            SIDES.map(async (side) => {
              const { page } = this.pages[side];
              if (step.type === "tap") {
                if ((step.input ?? "touch") === "touch")
                  await page.touchscreen.tap(step.x, step.y);
                else await page.mouse.click(step.x, step.y);
              } else if (step.type === "wheel") {
                await page.mouse.move(step.x, step.y);
                await page.mouse.wheel(step.deltaX ?? 0, step.deltaY);
              } else if (step.type === "press")
                await page.keyboard.press(step.key);
              else if (step.type === "text")
                await page.keyboard.insertText(step.text);
            }),
          );
        if(this.config.motionSampling)await sampleReferenceMotion(this.pages.reference.page);
        await this.advance(this.config.afterActionMs);
      }
      await this.settlePendingIO();
      await this.settleAssets();
      this.touching=touching;
      if (record) this.steps.push(structuredClone(step));
      if (step.type === "checkpoint") return await this.checkpoint(step.name);
      await this.saveReport();
      return this.status();
    } catch (error) {
      this.failed = true;
      throw error;
    }
  }
  async touch(step) {
    const type={start:'touchStart',move:'touchMove',end:'touchEnd',cancel:'touchCancel'}[step.phase];
    await Promise.all(SIDES.map(side=>this.pages[side].cdp.send('Input.dispatchTouchEvent',{
      type,touchPoints:['touchEnd','touchCancel'].includes(type)?[]:[{x:step.x,y:step.y,id:1,radiusX:1,radiusY:1,force:1}],
    })));
  }
  async drag(step) {
    const touch = (step.input ?? "touch") === "touch";
    const send = async (type, p) =>
      Promise.all(
        SIDES.map(async (side) => {
          const { page, cdp } = this.pages[side];
          if (touch) {
            // CDP may acknowledge a coalesced move before Chromium dispatches
            // it. Keep both JS clocks paused until the physical input arrived;
            // otherwise one side can start its rAF feedback one frame later.
            if(type==='touchMove')await page.evaluate(()=>{
              window.__fidelityTouchAck=new Promise(resolve=>{
                const types=['pointermove','touchmove','pointercancel'];
                const done=()=>{for(const t of types)document.removeEventListener(t,done,true);resolve();};
                for(const t of types)document.addEventListener(t,done,{capture:true,once:true});
              });
            });
            await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:p.x,y:p.y,id:1,radiusX:1,radiusY:1,force:1}]});
            if(type==='touchMove'){
              let timeout;try{await Promise.race([page.evaluate(()=>window.__fidelityTouchAck),new Promise((_,reject)=>timeout=setTimeout(()=>reject(Error('Physical touch move was not dispatched')),2000))]);}finally{clearTimeout(timeout);}
            }
          } else if (type === "touchStart") {
            await page.mouse.move(p.x, p.y);
            await page.mouse.down();
          } else if (type === "touchEnd") await page.mouse.up();
          else await page.mouse.move(p.x, p.y);
        }),
      );
    await send("touchStart", step.points[0]);
    for (const point of step.points.slice(1)) {
      await this.advance(point.dt ?? 16);
      await send("touchMove", point);
    }
    await send("touchEnd", step.points.at(-1));
  }
  async frames() {
    if (!this.config) throw new Error("先载入一组页面");
    const buffers = await Promise.all(
      SIDES.map((side) =>
        this.pages[side].page.screenshot({
          type: "png",
          animations: this.config.screenshotAnimations ?? "disabled",
          timeout: 10000,
        }),
      ),
    );
    return Object.fromEntries(SIDES.map((side, i) => [side, buffers[i]]));
  }
  async inspect(side) {
    return this.pages[side].page.evaluate(async (compareFullState) => {
      const hook = window.__fidelity;
      let state =
        typeof hook?.getState === "function" ? await hook.getState() : null;
      if(compareFullState){if(typeof hook?.getFullState!=="function")throw new Error("完整状态比较需要 __fidelity.getFullState");state={...state,fullState:await hook.getFullState()};if(typeof hook.getUIState==='function')state.uiState=await hook.getUIState();}
      const visibleDOM = [...document.querySelectorAll("body *")]
        .filter(
          (n) =>
            !["CANVAS", "SCRIPT", "STYLE", "LINK"].includes(n.tagName) &&
            [...n.childNodes].some(
              (c) => c.nodeType === 3 && c.textContent.trim(),
            ) &&
            n.getBoundingClientRect().width > 0,
        )
        .slice(0, 20)
        .map((n) => ({
          tag: n.tagName,
          id: n.id,
          text: n.textContent.slice(0, 80),
        }));
      return {
        state,
        contexts: window.__labContexts,
        canvases: [...document.querySelectorAll("canvas")].map((c) => ({
          width: c.width,
          height: c.height,
          cssWidth: c.getBoundingClientRect().width,
          cssHeight: c.getBoundingClientRect().height,
        })),
        visibleDOM,
      };
    },this.config.compareFullState===true);
  }
  async checkpoint(name) {
    const frames = await this.frames();
    const { metrics, overlay, heatmap } = comparePNGs(
      frames.reference,
      frames.candidate,
      this.config.comparison,
      this.config.viewport.deviceScaleFactor,
    );
    const [reference, candidate] = await Promise.all(
      SIDES.map((side) => this.inspect(side)),
    );
    const id = String(this.checkpoints.length + 1).padStart(3, "0");
    const files = Object.fromEntries(
      ["reference", "candidate", "overlay", "heatmap"].map((k) => [
        k,
        `${id}-${k}.png`,
      ]),
    );
    await Promise.all(
      Object.entries({ ...frames, overlay, heatmap }).map(([k, bytes]) =>
        fs.writeFile(path.join(this.outputDir, files[k]), bytes),
      ),
    );
    files.layout = `${id}-layout.json`;
    await fs.writeFile(
      path.join(this.outputDir, files.layout),
      JSON.stringify(await captureLayout(this.pages.reference.page), null, 2),
    );
    const stateEqual =
      reference.state === null || candidate.state === null
        ? null
        : isDeepStrictEqual(reference.state, candidate.state);
    const runtimeErrors = Object.values(this.diagnostics)
      .flat()
      .filter((x) => x.kind !== "warning").length;
    const checkpoint = {
      id,
      name,
      elapsedMs: this.elapsedMs,
      metrics,
      stateEqual,
      runtimeErrors,
      passed: metrics.passed && stateEqual !== false && !runtimeErrors,
      reference,
      candidate,
      referenceImageSha256:createHash('sha256').update(frames.reference).digest('hex'),
      files,
    };
    this.checkpoints.push(checkpoint);
    await this.saveReport();
    return this.status();
  }
  async replay(flow) {
    if (!this.config) throw new Error("先载入一组页面");
    validateFlow(flow, this.config);
    const config = {...this.config,...(flow.timing?.afterActionMs===undefined?{}:{afterActionMs:flow.timing.afterActionMs})};
    await this.start(config); // Always begin from clean, independent storage.
    for (const step of flow.steps) await this.perform(step);
    return this.status();
  }
  flow() {
    return {
      version: 1,
      name: this.config.name,
      viewport: {
        width: this.config.viewport.width,
        height: this.config.viewport.height,
      },
      timing: {afterActionMs:this.config.afterActionMs},
      steps: this.steps,
    };
  }
  status() {
    if (!this.config) return { active: false };
    return {
      active: true,
      name: this.config.name,
      runId: this.runId,
      viewport: this.config.viewport,
      clock: this.config.clock,
      elapsedMs: this.elapsedMs,
      steps: this.steps,
      checkpoints: this.checkpoints,
      diagnostics: this.diagnostics,
      failed: this.failed,
      reportUrl: `/artifacts/${this.runId}/report.html`,
    };
  }
  async saveReport() {
    const report = {
      version: 1,
      name: this.config.name,
      createdAt: new Date().toISOString(),
      passed:
        this.checkpoints.length > 0 &&
        this.checkpoints.every((c) => c.passed) &&
        !Object.values(this.diagnostics)
          .flat()
          .some((x) => x.kind !== "warning"),
      flowHash:createHash('sha256').update(JSON.stringify(this.steps)).digest('hex'),
      environment: {
        browser: this.browser.version(),
        node: process.version,
        platform: process.platform,
        candidateBuild:this.candidateBuild,
        controlledRafQuantumMs:this.config.clock==='controlled'?16:null,
      },
      config: this.config,
      checkpoints: this.checkpoints,
      diagnostics: this.diagnostics,
    };
    await fs.writeFile(
      path.join(this.outputDir, "flow.json"),
      JSON.stringify(this.flow(), null, 2),
    );
    await writeReport(this.outputDir, report);
  }
  async closeContexts() {
    await Promise.all(this.contexts.map((context) => context.close()));
    this.contexts = [];
    this.pages = {};
  }
  async close() {
    await this.closeContexts();
    await this.browser?.close();
    this.browser = null;
  }
}
