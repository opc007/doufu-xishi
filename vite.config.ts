import { defineConfig } from "vite";

export default defineConfig({
  // GitHub Pages serves the game from a subfolder; the main site serves it from the root.
  base: process.env.GITHUB_ACTIONS ? "./" : "/",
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
});
