import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "../../tests/e2e",
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:3410",
    trace: "retain-on-failure",
    launchOptions: {
      args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
    },
    permissions: ["camera", "clipboard-read", "clipboard-write"],
  },
  projects: [
    {
      name: "desktop-chromium",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } },
    },
    {
      name: "mobile-chromium",
      use: { ...devices["Pixel 5"] },
    },
  ],
  webServer: [
    {
      command:
        "cd ../api && uv run uvicorn chromalens.main:app --host 127.0.0.1 --port 8410",
      url: "http://127.0.0.1:8410/healthz",
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      command: "API_ORIGIN=http://127.0.0.1:8410 pnpm start --port 3410 --hostname 127.0.0.1",
      url: "http://127.0.0.1:3410",
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
});
