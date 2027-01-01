import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import { loadConfig, safeFile } from "./lib/config.mjs";
import { FidelitySession } from "./lib/session.mjs";

export const LAB_ROOT = path.dirname(fileURLToPath(import.meta.url));
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".mp4": "video/mp4",
  ".wasm": "application/wasm",
  ".bin": "application/octet-stream",
};
async function body(req) {
  const parts = [];
  let bytes = 0;
  for await (const part of req) {
    bytes += part.length;
    if (bytes > 2_000_000) throw new Error("请求超过 2 MB");
    parts.push(part);
  }
  return JSON.parse(Buffer.concat(parts).toString() || "{}");
}
export async function startServer({
  port = 4173,
  configFile,
  chromiumOptions = {},
  artifactsDir = path.join(LAB_ROOT, "artifacts"),
} = {}) {
  const token = randomBytes(24).toString("hex");
  let session, origin;
  const configNames = (await fs.readdir(path.join(LAB_ROOT, "configs")).catch(error=>{if(error.code==="ENOENT")return [];throw error;})).filter(
    (n) => n.endsWith(".json"),
  );
  const configs = await Promise.all(
    configNames.map(async (id) => ({
      id,
      name: JSON.parse(
        await fs.readFile(path.join(LAB_ROOT, "configs", id), "utf8"),
      ).name,
    })),
  );
  const json = (res, value, status = 200) => {
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    });
    res.end(JSON.stringify(value));
  };
  const serve = async (res, root, requestPath) => {
    const file = await safeFile(root, requestPath);
    if (!file || !MIME[path.extname(file).toLowerCase()]) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(file).toLowerCase()],
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    });
    res.end(await fs.readFile(file));
  };
  const server = http.createServer(async (req, res) => {
    try {
      // A loopback-only service; reject DNS rebinding and cross-origin API writes.
      if (req.headers.host !== new URL(origin).host)
        return json(res, { error: "Invalid Host" }, 403);
      const url = new URL(req.url, origin);
      const pathname = decodeURIComponent(url.pathname);
      if (req.method === "GET" && pathname === "/api/bootstrap")
        return json(res, { token, configs, status: session.status() });
      if (req.method === "GET" && pathname === "/api/state")
        return json(res, session.status());
      if (req.method === "GET" && pathname === "/api/frame") {
        if (!["reference", "candidate"].includes(url.searchParams.get("side")))
          return json(res, { error: "无效的 side" }, 400);
        const frame = await session.exclusive(() => {
          if (!session.config) throw new Error("先载入一组页面");
          return session.pages[url.searchParams.get("side")].page.screenshot({
            type: "png",
            animations: "disabled",
            timeout: 10000,
          });
        });
        res.writeHead(200, {
          "Content-Type": "image/png",
          "Cache-Control": "no-store",
        });
        res.end(frame);
        return;
      }
      if (req.method === "POST" && pathname.startsWith("/api/")) {
        if (
          req.headers["x-lab-token"] !== token ||
          (req.headers.origin && req.headers.origin !== origin)
        )
          return json(res, { error: "Invalid token / origin" }, 403);
        const data = await body(req);
        const result = await session.exclusive(async () => {
          if (pathname === "/api/start") {
            const file =
              data.config === "__custom__" && configFile
                ? configFile
                : configNames.includes(data.config)
                  ? path.join(LAB_ROOT, "configs", data.config)
                  : null;
            if (!file) throw new Error("未找到配置文件");
            const config = await loadConfig(file);
            return session.start(config);
          }
          if (pathname === "/api/step") return session.perform(data);
          if (pathname === "/api/replay") return session.replay(data);
          if (pathname === "/api/reset") {
            if (!session.config) throw new Error("先载入页面");
            return session.start(session.config);
          }
          throw new Error("未知接口");
        });
        return json(res, result);
      }
      if (req.method !== "GET" && req.method !== "HEAD")
        return json(res, { error: "Method not allowed" }, 405);
      if (pathname.startsWith("/artifacts/"))
        return await serve(
          res,
          await fs.realpath(artifactsDir),
          pathname.slice("/artifacts".length),
        );
      return await serve(
        res,
        path.join(LAB_ROOT, "public"),
        pathname === "/" ? "/index.html" : pathname,
      );
    } catch (error) {
      if (!res.headersSent) json(res, { error: error.message }, 400);
      else res.end();
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  origin = `http://127.0.0.1:${server.address().port}`;
  // Separate origins preserve root-relative asset URLs and prevent access to the controller.
  const contentServers = [],
    contentOrigins = {};
  for (const side of ["reference", "candidate"]) {
    const contentServer = http.createServer(async (req, res) => {
      try {
        if (req.headers.host !== new URL(contentOrigins[side]).host)
          return json(res, { error: "Invalid Host" }, 403);
        if (!session?.config || !["GET", "HEAD"].includes(req.method))
          return json(res, { error: "未载入页面 / Method not allowed" }, 404);
        const url = new URL(req.url, contentOrigins[side]);
        await serve(
          res,
          session.config[side].root,
          decodeURIComponent(
            url.pathname === "/"
              ? "/" + session.config[side].entry.split("?")[0]
              : url.pathname,
          ),
        );
      } catch (error) {
        if (!res.headersSent) json(res, { error: error.message }, 400);
        else res.end();
      }
    });
    await new Promise((resolve, reject) => {
      contentServer.once("error", reject);
      contentServer.listen(0, "127.0.0.1", resolve);
    });
    contentServers.push(contentServer);
    contentOrigins[side] = `http://127.0.0.1:${contentServer.address().port}`;
  }
  session = new FidelitySession({
    origin,
    contentOrigins,
    artifactsDir,
    chromiumOptions: {
      ...(process.env.LAB_BROWSER_CHANNEL
        ? { channel: process.env.LAB_BROWSER_CHANNEL }
        : {}),
      ...chromiumOptions,
    },
  });
  if (configFile) configs.unshift({ id: "__custom__", name: "命令行指定配置" });
  return {
    server,
    session,
    origin,
    token,
    close: async () => {
      await session.close();
      await Promise.all(
        [...contentServers, server].map(
          (s) => new Promise((resolve) => s.close(resolve)),
        ),
      );
    },
  };
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const get = (flag) => {
    const i = process.argv.indexOf(flag);
    return i < 0 ? undefined : process.argv[i + 1];
  };
  const app = await startServer({
    port: Number(get("--port") ?? 4173),
    configFile: get("--config"),
  });
  console.log(
    `HTML Fidelity Lab: ${app.origin}\n选择配置并点击「载入页面」。Ctrl+C 退出。`,
  );
  for (const signal of ["SIGINT", "SIGTERM"])
    process.once(signal, async () => {
      await app.close();
      process.exit(0);
    });
}
