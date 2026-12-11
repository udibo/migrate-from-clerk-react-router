import { defineConfig, devices } from "@playwright/test";
import { provider, providerConfigured, providerName } from "./e2e/provider.ts";

const port = Number(process.env.PORT ?? 3000);
const appOrigin = `http://localhost:${port}`;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  retries: 0,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: {
    baseURL: appOrigin,
    // A trace records what each step typed, the test user's password included.
    trace: process.env.CI ? "off" : "retain-on-failure",
    ...devices["Desktop Chrome"],
  },
  projects: [
    { name: "setup", testMatch: "global.setup.ts" },
    { name: "chromium", testMatch: "*.e2e.ts", dependencies: ["setup"] },
  ],
  webServer: providerConfigured
    ? {
        command: "npm run build && node e2e/serve.ts",
        url: appOrigin,
        env: {
          PORT: String(port),
          APP_ORIGIN: appOrigin,
          E2E_PROVIDER: providerName,
          OAUTH2_ISSUER: provider.issuer,
          ACCOUNT_URL: provider.accountUrl,
        },
        reuseExistingServer: false,
        gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 },
        stdout: "pipe",
        timeout: 120_000,
      }
    : undefined,
});
