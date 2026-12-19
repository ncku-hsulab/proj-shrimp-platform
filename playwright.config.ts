import { defineConfig } from "@playwright/test";

// The process and its SQLite database live only as long as this test run.
// Do not reuse an existing service, even if it is listening on this port.
const endpoint = "127.0.0.1:18740";
export default defineConfig({
  testDir: "./tests",
  timeout: 30_000,
  expect: { timeout: 6500 },
  workers: 1,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? "github" : "line",
  use: {
    baseURL: "http://" + endpoint,
    timezoneId: "Asia/Taipei",
    viewport: { width: 1440, height: 900 },
    locale: "zh-TW",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    actionTimeout: 6500,
  },
  webServer: {
    command:
      "cd apps/api && go run ./cmd/api -demo -db :memory: -addr " +
      endpoint +
      " -web ../dashboard/dist/client",
    url: "http://" + endpoint + "/healthz",
    timeout: 120_000,
    reuseExistingServer: false,
    gracefulShutdown: { signal: "SIGTERM", timeout: 8000 },
  },
});
