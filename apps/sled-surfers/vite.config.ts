import { defineConfig } from "vitest/config";

// https://vite.dev/config/
export default defineConfig({
  server: {
    host: "0.0.0.0",
    port: 5174,
    strictPort: true,
    allowedHosts: ["webcam2.azizhome.net"],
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
