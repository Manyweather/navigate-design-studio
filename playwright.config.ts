import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  timeout: 45_000,
  reporter: "html",
  use: {
    baseURL: "http://127.0.0.1:4173/navigate-design-studio/",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "pnpm build && pnpm preview --host 127.0.0.1 --port 4173",
    url: "http://127.0.0.1:4173/navigate-design-studio/",
    reuseExistingServer: true,
    timeout: 120_000,
  },
  projects: [
    { name: "laptop-1440", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "laptop-1024", use: { ...devices["Desktop Chrome"], viewport: { width: 1024, height: 768 } } },
    { name: "tablet-768", use: { ...devices["iPad (gen 7)"], viewport: { width: 768, height: 1024 } } },
    { name: "phone-375", use: { ...devices["iPhone 13"], viewport: { width: 375, height: 812 } } },
  ],
});
