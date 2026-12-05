import { defineConfig, devices } from "@playwright/test"

const host = process.env.PLAYWRIGHT_HOST ?? "localhost"
const port = Number(process.env.PLAYWRIGHT_PORT ?? 3011)

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  reporter: "list",
  use: {
    baseURL: `http://${host}:${port}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile-chromium", use: { ...devices["iPhone 13"] } },
  ],
  webServer: process.env.PLAYWRIGHT_EXTERNAL_SERVER === "1" ? undefined : {
    command: `pnpm dev --port ${port}`,
    url: `http://${host}:${port}`,
    env: {
      UI01D_SHARE_FIXTURE: "1",
      NODE_OPTIONS: [process.env.NODE_OPTIONS, "--require=./qa/ui01d-share-fetch.cjs"]
        .filter(Boolean)
        .join(" "),
    },
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
})
