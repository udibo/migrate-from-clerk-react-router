import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

if (existsSync(".env")) process.loadEnvFile(".env");

export const instanceConfigured = ["VITE_CLERK_PUBLISHABLE_KEY", "CLERK_SECRET_KEY"].every((name) =>
  Boolean(process.env[name]),
);

const port = Number(process.env.PORT ?? 3000);

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  retries: 0,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: {
    baseURL: `http://localhost:${port}`,
    // A trace records what each step typed, the test user's password included.
    trace: process.env.CI ? "off" : "retain-on-failure",
    ...devices["Desktop Chrome"],
  },
  projects: [
    { name: "setup", testMatch: "global.setup.ts" },
    { name: "chromium", testMatch: "*.e2e.ts", dependencies: ["setup"] },
  ],
  webServer: instanceConfigured
    ? {
        command: "npm run build && npm run start",
        url: `http://localhost:${port}`,
        env: {
          PORT: String(port),
          CLERK_SIGN_IN_URL: "/sign-in",
          CLERK_SIGN_IN_FALLBACK_REDIRECT_URL: "/",
          CLERK_SIGN_UP_FALLBACK_REDIRECT_URL: "/",
        },
        reuseExistingServer: false,
        timeout: 120_000,
      }
    : undefined,
});
