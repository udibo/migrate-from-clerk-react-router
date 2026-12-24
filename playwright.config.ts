import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { LOCAL_ISSUER, localSeed, provider, providerConfigured, providerName } from "./e2e/provider.ts";

const port = Number(process.env.PORT ?? 3000);
const appOrigin = `http://${provider.appHost}:${port}`;

// @udibo/oauth2's local identity provider, seeded from e2e/idp.json. Its callback on 127.0.0.1 matches any port, and
// a copy of the seed adds the app's origin as the post-logout redirect.
function localProvider() {
  const [client] = localSeed.clients;
  const config = join(mkdtempSync(join(tmpdir(), "e2e-idp-")), "idp.json");
  writeFileSync(
    config,
    JSON.stringify({ ...localSeed, clients: [{ ...client, postLogoutRedirectUris: [`${appOrigin}/`] }] }),
  );
  return {
    command: `npx udibo-oauth2 idp dev --config ${config} --port ${new URL(LOCAL_ISSUER).port} --issuer ${LOCAL_ISSUER}`,
    url: `${LOCAL_ISSUER}/.well-known/openid-configuration`,
    reuseExistingServer: false,
  };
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
  webServer: providerConfigured
    ? [
        ...(providerName === "local" ? [localProvider()] : []),
        {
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
        },
      ]
    : undefined,
});
