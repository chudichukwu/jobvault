import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

// Plain Vite multi-entry build (no @crxjs): the manifest in public/ is copied
// verbatim and points at the deterministic output paths below. This keeps the
// toolchain to one well-maintained tool and makes dist/ easy to inspect.
export default defineConfig({
  base: "./",
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        popup: resolve(import.meta.dirname, "src/popup/popup.html"),
        dashboard: resolve(import.meta.dirname, "src/dashboard/dashboard.html"),
        "service-worker": resolve(import.meta.dirname, "src/background/service-worker.ts"),
      },
      output: {
        entryFileNames: (chunk) =>
          chunk.name === "service-worker" ? "service-worker.js" : "assets/[name]-[hash].js",
        chunkFileNames: "assets/[name]-[hash].js",
        assetFileNames: "assets/[name]-[hash][extname]",
      },
    },
  },
  test: {
    include: ["tests/**/*.test.ts"],
  },
});
