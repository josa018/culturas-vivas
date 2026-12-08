import fs from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import dotenv from "dotenv";
import { build, defineConfig, type Plugin } from "vite";

const API_PREFIX = "/api/";
const MAX_BODY_BYTES = 64 * 1024;
const PWA_BUILD_TOKENS = {
  ROOT_PATH: "/",
  INDEX_HTML_PATH: "/index.html",
  PRECACHE_MANIFEST_FILENAME: "precache-manifest.json",
  SERVICE_WORKER_SOURCE: "src/pwa/sw.ts",
  SERVICE_WORKER_FILENAME: "sw.js",
  SERVICE_WORKER_IIFE_NAME: "CulturasVivasSw",
  EXCLUDED_PRECACHE_PATHS: new Set<string>([
    "/sw.js",
    "/precache-manifest.json",
  ]),
  EXCLUDED_PRECACHE_EXTENSIONS: new Set<string>([".map", ".md"]),
} as const;

function normalizePublicUrlPath(rawPath: string): string {
  const forwardSlashes = rawPath.replace(/\\/g, "/").replace(/^\/+/, "");
  return `/${forwardSlashes}`;
}

export function buildPrecacheAssetList(
  bundleFiles: readonly string[],
  publicFiles: readonly string[],
): string[] {
  const unique = new Set<string>([
    PWA_BUILD_TOKENS.ROOT_PATH,
    PWA_BUILD_TOKENS.INDEX_HTML_PATH,
  ]);

  for (const file of [...bundleFiles, ...publicFiles]) {
    const trimmed = file.trim();
    if (!trimmed) {
      continue;
    }
    const normalized = normalizePublicUrlPath(trimmed);
    if (PWA_BUILD_TOKENS.EXCLUDED_PRECACHE_PATHS.has(normalized)) {
      continue;
    }
    const extension = path.extname(normalized).toLowerCase();
    if (PWA_BUILD_TOKENS.EXCLUDED_PRECACHE_EXTENSIONS.has(extension)) {
      continue;
    }
    unique.add(normalized);
  }

  return Array.from(unique);
}

function listFilesRecursively(baseDir: string, currentDir = baseDir): string[] {
  if (!fs.existsSync(currentDir)) {
    return [];
  }
  const results: string[] = [];
  for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFilesRecursively(baseDir, fullPath));
    } else if (entry.isFile()) {
      results.push(path.relative(baseDir, fullPath));
    }
  }
  return results;
}

function pwaBuildPlugin(): Plugin {
  let rootDir = process.cwd();
  let outDir = path.resolve(rootDir, "dist");
  let publicDir = path.resolve(rootDir, "public");
  let isBuildCommand = false;

  return {
    name: "culturas-vivas-pwa-build",
    configResolved(config) {
      rootDir = config.root;
      outDir = path.resolve(config.root, config.build.outDir);
      publicDir = config.publicDir
        ? path.resolve(config.root, config.publicDir)
        : path.resolve(config.root, "public");
      isBuildCommand = config.command === "build";
    },
    async closeBundle() {
      if (!isBuildCommand) {
        return;
      }

      const distFiles = listFilesRecursively(outDir);
      const publicFiles = listFilesRecursively(publicDir);
      const assets = buildPrecacheAssetList(distFiles, publicFiles);

      const manifestPath = path.join(
        outDir,
        PWA_BUILD_TOKENS.PRECACHE_MANIFEST_FILENAME,
      );
      fs.writeFileSync(
        manifestPath,
        `${JSON.stringify({ assets }, null, 2)}\n`,
        "utf8",
      );

      await build({
        configFile: false,
        root: rootDir,
        publicDir: false,
        logLevel: "silent",
        build: {
          outDir,
          emptyOutDir: false,
          sourcemap: false,
          minify: true,
          lib: {
            entry: path.resolve(
              rootDir,
              PWA_BUILD_TOKENS.SERVICE_WORKER_SOURCE,
            ),
            formats: ["iife"],
            name: PWA_BUILD_TOKENS.SERVICE_WORKER_IIFE_NAME,
            fileName: () => PWA_BUILD_TOKENS.SERVICE_WORKER_FILENAME,
          },
        },
      });
    },
  };
}

function loadLocalEnv(): void {
  dotenv.config({ path: ".env.local", quiet: true });
  dotenv.config({ path: ".env", quiet: true });
}

export function resolveApiHandlerFile(
  apiRootDir: string,
  urlPath: string,
): string | null {
  if (!urlPath.startsWith(API_PREFIX)) {
    return null;
  }

  const relativeRoute = urlPath.slice(API_PREFIX.length).replace(/\/+$/, "");
  if (!relativeRoute || relativeRoute.includes("..")) {
    return null;
  }

  const candidate = path.resolve(apiRootDir, `${relativeRoute}.ts`);
  const normalizedRoot = `${path.resolve(apiRootDir)}${path.sep}`;
  if (!candidate.startsWith(normalizedRoot)) {
    return null;
  }

  // Internal helper modules prefixed with '_' are not HTTP endpoints
  const segments = relativeRoute.split("/");
  if (segments.some((seg) => seg.startsWith("_"))) {
    return null;
  }

  return fs.existsSync(candidate) ? candidate : null;
}

function readRawBody(req: IncomingMessage): Promise<string | undefined> {
  if (req.method === "GET" || req.method === "HEAD") {
    return Promise.resolve(undefined);
  }

  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;

    req.on("data", (chunk: Buffer) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      if (chunks.length === 0) {
        resolve(undefined);
        return;
      }
      resolve(Buffer.concat(chunks).toString("utf8"));
    });

    req.on("error", reject);
  });
}

function sendJson(
  res: ServerResponse,
  statusCode: number,
  payload: unknown,
): void {
  if (res.headersSent) {
    return;
  }
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

function localApiServerlessPlugin(): Plugin {
  return {
    name: "culturas-vivas-local-api",
    configureServer(server) {
      loadLocalEnv();
      const apiRootDir = path.resolve(process.cwd(), "api");

      server.middlewares.use(async (req, res, next) => {
        const rawUrl = req.url;
        if (!rawUrl || !rawUrl.startsWith(API_PREFIX)) {
          next();
          return;
        }

        const pathname = rawUrl.split("?")[0];
        const handlerFile = resolveApiHandlerFile(apiRootDir, pathname);

        if (!handlerFile) {
          sendJson(res, 404, { error: "API route not found." });
          return;
        }

        try {
          const body = await readRawBody(req);
          const mod = (await server.ssrLoadModule(handlerFile)) as {
            default?: (
              sReq: {
                method?: string;
                url?: string;
                body?: unknown;
                headers?: Record<string, string | string[] | undefined>;
              },
              sRes: {
                setHeader?: (name: string, value: string) => void;
                status: (code: number) => { json: (data: unknown) => void };
              },
            ) => Promise<void> | void;
          };

          if (typeof mod.default !== "function") {
            sendJson(res, 500, { error: "Invalid serverless handler export." });
            return;
          }

          await mod.default(
            {
              method: req.method,
              url: rawUrl,
              body,
              headers: req.headers,
            },
            {
              setHeader: (name: string, value: string) => {
                if (!res.headersSent) {
                  res.setHeader(name, value);
                }
              },
              status: (statusCode: number) => ({
                json: (payload: unknown) => {
                  sendJson(res, statusCode, payload);
                },
              }),
            },
          );

          if (!res.writableEnded) {
            res.end();
          }
        } catch (err) {
          console.error("[local-api] Handler error:", err);
          sendJson(res, 500, { error: "Local API execution failed." });
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [localApiServerlessPlugin(), pwaBuildPlugin()],
});
