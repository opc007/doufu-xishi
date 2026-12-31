import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const rootDir = dirname(fileURLToPath(import.meta.url));

const xhs = process.env.XHS === "1";

export default defineConfig({
  // GitHub Pages serves the game from a subfolder; the main site serves it from the root.
  // The Xiaohongshu zip is opened from a local container path, so every file is relative.
  base: xhs || process.env.GITHUB_ACTIONS ? "./" : "/",
  define: {
    __XHS__: JSON.stringify(xhs),
  },
  resolve: {
    alias: xhs ? [{ find: "./share", replacement: resolve(rootDir, "src/share-xhs.ts") }] : [],
  },
  server: {
    host: "127.0.0.1",
    port: 43147,
    strictPort: true,
  },
  preview: {
    host: "127.0.0.1",
    port: 43147,
    strictPort: true,
  },
  build: xhs
    ? {
        outDir: "dist-xhs",
        emptyOutDir: true,
        target: ["es2017", "chrome61"],
        cssTarget: "chrome61",
        sourcemap: false,
        modulePreload: false,
        assetsInlineLimit: 0,
        rollupOptions: {
          input: resolve(rootDir, "xhs/index.html"),
          output: {
            format: "iife",
            inlineDynamicImports: true,
            entryFileNames: "assets/game.js",
            chunkFileNames: "assets/[name].js",
            assetFileNames: (info) => (info.names?.[0]?.endsWith(".css") || info.name?.endsWith(".css") ? "style.css" : "assets/[name][extname]"),
          },
        },
      }
    : undefined,
});
