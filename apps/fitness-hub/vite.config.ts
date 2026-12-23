import { mediapipeAssets } from "@webcam-games/mediapipe-assets/vite";
import { defineConfig } from "vitest/config";

// https://vite.dev/config/
export default defineConfig({
  plugins: [mediapipeAssets()],
  // Relative asset URLs so the static dist/ works when Caddy serves it at the
  // root of fitness.azizhome.net (or from any sub-path).
  base: "./",
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: false,
  },
  server: {
    host: "0.0.0.0",
    port: 5176,
    strictPort: true,
    allowedHosts: ["fitness.azizhome.net"],
  },
  preview: {
    host: "0.0.0.0",
    port: 4176,
    strictPort: true,
    allowedHosts: ["fitness.azizhome.net"],
  },
  devtools: {
    apply: "serve",
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
