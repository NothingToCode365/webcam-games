import { mediapipeAssets } from "@webcam-games/mediapipe-assets/vite";
import { defineConfig } from "vitest/config";

// https://vite.dev/config/
export default defineConfig({
  plugins: [mediapipeAssets()],
  server: {
    host: "0.0.0.0",
    allowedHosts: ["webcam.azizhome.net"],
  },
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: "serve",
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
