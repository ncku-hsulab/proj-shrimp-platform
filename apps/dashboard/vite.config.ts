import { defineConfig, type Connect } from "vite";
import compression from "compression";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

export default defineConfig({
  plugins: [
    {
      name: "compress-dev-modules",
      apply: "serve",
      enforce: "post",
      // Skip inline maps for third-party modules only. Keep application
      // sources and server stack traces available for normal debugging.
      transform(code, id) {
        if (
          this.environment.name === "client" &&
          id.includes("/node_modules/") &&
          process.env.SHRIMP_DEV_VENDOR_MAPS !== "1"
        ) {
          return { code, map: { mappings: "" } };
        }
      },
      configureServer({ middlewares }) {
        // Vite serves unbundled modules over the remote preview tunnel.
        // Leave HTML, API responses and live event streams untouched.
        middlewares.use(
          compression({
            level: 3,
            filter: (_, res) =>
              /^(text|application)\/(javascript|css)\b/.test(String(res.getHeader("Content-Type"))),
          }) as Connect.NextHandleFunction,
        );
      },
    },
    {
      name: "watch-shared-ui",
      apply: "serve",
      // Files outside the root are watched one by one, and that watch is lost
      // when git replaces the file. Watch the folder so merges are picked up.
      configureServer({ watcher }) {
        watcher.add(fileURLToPath(new URL("../../packages/ui/src", import.meta.url)));
      },
    },
    tanstackStart({ spa: { enabled: true } }),
    react(),
  ],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "@ui": fileURLToPath(new URL("../../packages/ui/src/index.ts", import.meta.url)),
    },
  },
  environments: {
    client: {
      build: {
        license: { fileName: "third-party-notices.txt" },
        rolldownOptions: {
          output: {
            codeSplitting: {
              groups: [
                // The scene changes independently of Three's engine. Keep both
                // engine chunks cacheable and loaded only by the map.
                {
                  name: "three-core",
                  test: /\/node_modules\/three\/build\/three\.core\.js$/,
                  priority: 15,
                },
                {
                  name: "three-webgl",
                  test: /\/node_modules\/three\/build\/three\.module\.js$/,
                  priority: 15,
                },
                {
                  name: "react-runtime",
                  test: /\/node_modules\/(react-dom|react|scheduler)\//,
                  priority: 30,
                },
                {
                  name: "motion",
                  test: /\/node_modules\/(motion|motion-dom|framer-motion|motion-utils)\//,
                  priority: 20,
                },
              ],
            },
          },
        },
      },
    },
  },
  server: {
    host: "127.0.0.1",
    port: 5273,
    strictPort: true,
    proxy: { "/api": { target: "http://127.0.0.1:8740", changeOrigin: true } },
  },
});
