import { defineConfig } from "vitest/config";

// https://vite.dev/config/
export default defineConfig({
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
