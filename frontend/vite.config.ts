import { defineConfig, loadEnv } from "vite";
import type { Plugin } from "vite";
import react from "@vitejs/plugin-react";

function offlineServiceWorker(): Plugin {
  return {
    name: "alex-offline-service-worker",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (request.url?.split("?")[0] !== "/sw.js") {
          next();
          return;
        }
        response.setHeader("Content-Type", "text/javascript; charset=utf-8");
        response.end(createServiceWorker([]));
      });
    },
    generateBundle(_options, bundle) {
      const assets = Object.keys(bundle)
        .filter((fileName) => fileName !== "sw.js")
        .map((fileName) => `./${fileName}`);
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: createServiceWorker(assets),
      });
    },
  };
}

function createServiceWorker(precache: string[]): string {
  return `
const CACHE_NAME = "alex-grid-v2.4.2";
const PRECACHE = ${JSON.stringify(["./", "./index.html", "./manifest.json", ...precache])};
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(PRECACHE)));
  self.skipWaiting();
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith("alex-grid-") && key !== CACHE_NAME).map(key => caches.delete(key))
  )));
  self.clients.claim();
});
self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.includes("/api/")) return;
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).then(response => {
      if (response.ok) caches.open(CACHE_NAME).then(cache => cache.put("./index.html", response.clone()));
      return response;
    }).catch(() => caches.match("./index.html")));
    return;
  }
  event.respondWith(caches.match(request).then(cached => cached || fetch(request).then(response => {
    if (response.ok && response.type === "basic") {
      caches.open(CACHE_NAME).then(cache => cache.put(request, response.clone()));
    }
    return response;
  })));
});
`;
}

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const configuredAllowedHosts = env.VITE_ALLOWED_HOSTS
    ?.split(",")
    .map((host) => host.trim())
    .filter(Boolean);
  const allowedHosts = [...new Set(["aiex.com", ...(configuredAllowedHosts || [])])];
  const apiTarget = env.BACK_NODE_PROXY_TARGET || env.VITE_BACK_NODE_URL || "http://127.0.0.1:3001";
  const devPort = Number(env.DEPLOY_FRONTEND_PORT || process.env.DEPLOY_FRONTEND_PORT || 8080);

  const isDev = command === "serve";

  return {
    plugins: [react(), offlineServiceWorker()],
    // Relative paths keep the same build usable in Tauri, Capacitor, and Vercel.
    base: "./",
    server: isDev
      ? {
          host: env.VITE_DEV_HOST || "127.0.0.1",
          port: devPort,
          strictPort: true,
          allowedHosts,
          proxy: {
            "/api": {
              target: apiTarget,
              changeOrigin: true,
            },
            "/ws": {
              target: apiTarget,
              changeOrigin: true,
              ws: true,
            },
          },
        }
      : undefined,
    build: {
      outDir: "dist",
      emptyOutDir: true,
      target: ["es2022", "chrome100", "safari15"],
      sourcemap: false,
      chunkSizeWarningLimit: 1000,
      // Ensure assets use relative paths for Vercel deployment
      assetsDir: "assets",
      rollupOptions: {
        output: {
          // Use content hashes for cache busting
          entryFileNames: "assets/[name]-[hash].js",
          chunkFileNames: "assets/[name]-[hash].js",
          assetFileNames: "assets/[name]-[hash].[ext]",
        },
      },
    },
    // Vercel-specific: ensure proper handling of environment variables
    define: {
      "import.meta.env.VITE_BACK_NODE_URL": JSON.stringify(env.VITE_BACK_NODE_URL || ""),
      "import.meta.env.VITE_WS_ENDPOINT": JSON.stringify(env.VITE_WS_ENDPOINT || ""),
      "import.meta.env.VITE_GOOGLE_CLIENT_ID": JSON.stringify(env.VITE_GOOGLE_CLIENT_ID || ""),
      "import.meta.env.VITE_DEMO_MODE": JSON.stringify(env.VITE_DEMO_MODE || "false"),
    },
  };
});
