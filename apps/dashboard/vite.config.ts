import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

export default defineConfig({
  plugins: [tanstackStart({ spa: { enabled: true } }), react()],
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
