import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

if (existsSync(".env")) process.loadEnvFile(".env");

export const instanceConfigured = ["VITE_CLERK_PUBLISHABLE_KEY", "CLERK_SECRET_KEY"].every((name) =>
  Boolean(process.env[name]),
);

const port = Number(process.env.PORT ?? 3000);
const appOrigin = `http://localhost:${port}`;

/** The instance's Frontend API host, which the Publishable Key encodes: `pk_test_` + base64 of the host and `$`. */
export function frontendApiHost(): string {
  const encoded = process.env.VITE_CLERK_PUBLISHABLE_KEY!.replace(/^pk_(test|live)_/, "");
  return Buffer.from(encoded, "base64").toString().replace(/\$$/, "");
}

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
  webServer: instanceConfigured
    ? {
        command: "npm run build && node e2e/serve.ts",
        url: appOrigin,
        env: {
          PORT: String(port),
          APP_ORIGIN: appOrigin,
          OAUTH2_ISSUER: `https://${frontendApiHost()}`,
          ACCOUNT_URL: `https://${frontendApiHost().replace(/\.clerk\.accounts\.dev$/, ".accounts.dev")}/user`,
        },
        reuseExistingServer: false,
        gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 },
        stdout: "pipe",
        timeout: 120_000,
      }
    : undefined,
});
