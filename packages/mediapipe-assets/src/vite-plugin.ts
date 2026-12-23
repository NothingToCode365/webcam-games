import { copyFileSync, createReadStream, existsSync, mkdirSync, statSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Connect, Plugin, ResolvedConfig } from "vite";

const ASSET_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../mediapipe");

const FILES = [
  "pose_landmarker_lite.task",
  "vision_wasm_internal.js",
  "vision_wasm_internal.wasm",
] as const;

const MIME: Record<string, string> = {
  ".js": "text/javascript",
  ".wasm": "application/wasm",
  ".task": "application/octet-stream",
};

function requestPath(url: string | undefined): string {
  if (!url) return "";
  const path = url.split("?")[0] ?? "";
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

function mediapipeFileName(urlPath: string): string | undefined {
  const marker = "/mediapipe/";
  const index = urlPath.lastIndexOf(marker);
  if (index === -1) return undefined;
  const name = urlPath.slice(index + marker.length);
  if (!name || name.includes("/") || name.includes("\\") || name.includes("..")) {
    return undefined;
  }
  return (FILES as readonly string[]).includes(name) ? name : undefined;
}

function serveMediapipe(
  req: IncomingMessage,
  res: ServerResponse,
  next: Connect.NextFunction,
): void {
  if (req.method !== "GET" && req.method !== "HEAD") {
    next();
    return;
  }

  const name = mediapipeFileName(requestPath(req.url));
  if (!name) {
    next();
    return;
  }

  const filePath = join(ASSET_DIR, name);
  if (!existsSync(filePath)) {
    next();
    return;
  }

  const stat = statSync(filePath);
  res.statusCode = 200;
  res.setHeader("Content-Type", MIME[extname(name)] ?? "application/octet-stream");
  res.setHeader("Content-Length", String(stat.size));
  res.setHeader("Cache-Control", "no-cache");
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  createReadStream(filePath).pipe(res);
}

function copyMediapipeAssets(outDir: string): void {
  const destDir = join(outDir, "mediapipe");
  mkdirSync(destDir, { recursive: true });
  for (const name of FILES) {
    copyFileSync(join(ASSET_DIR, name), join(destDir, name));
  }
}

/** Serve and copy the shared MediaPipe files at each app's existing /mediapipe/ URLs. */
export function mediapipeAssets(): Plugin {
  let resolved: ResolvedConfig | undefined;

  return {
    name: "mediapipe-assets",
    configResolved(config) {
      resolved = config;
    },
    configureServer(server) {
      server.middlewares.use(serveMediapipe);
    },
    configurePreviewServer(server) {
      server.middlewares.use(serveMediapipe);
    },
    closeBundle() {
      if (!resolved || resolved.command !== "build") return;
      const outDir = resolve(resolved.root, resolved.build.outDir);
      copyMediapipeAssets(outDir);
    },
  };
}
