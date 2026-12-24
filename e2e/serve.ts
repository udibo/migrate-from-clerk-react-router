/**
 * The test server: serves the built app as a client of the chosen provider. Against Clerk it registers an OAuth
 * application for this run and deletes it when Playwright stops the server; against Udibo it uses the tenant's
 * existing application from `UDIBO_CLIENT_ID` and `UDIBO_CLIENT_SECRET`, and against the local provider the client
 * seeded in `e2e/idp.json`.
 */
import { spawn } from "node:child_process";
import { createOAuthApplication, deleteOAuthApplication } from "./oauth-application.ts";
import { localSeed, providerName } from "./provider.ts";

const origin = process.env.APP_ORIGIN!;
const application =
  providerName === "clerk"
    ? await createOAuthApplication(`${origin}/auth/callback`)
    : providerName === "local"
      ? { id: null, clientId: localSeed.clients[0].id, clientSecret: localSeed.clients[0].secret }
      : { id: null, clientId: process.env.UDIBO_CLIENT_ID!, clientSecret: process.env.UDIBO_CLIENT_SECRET! };

const server = spawn(process.execPath, ["build/server/index.js"], {
  stdio: "inherit",
  env: { ...process.env, OAUTH2_CLIENT_ID: application.clientId, OAUTH2_CLIENT_SECRET: application.clientSecret },
});

let stopping = false;
async function stop(code: number): Promise<never> {
  if (!stopping) {
    stopping = true;
    server.kill("SIGTERM");
    if (application.id) await deleteOAuthApplication(application.id).catch((error: unknown) => console.error(error));
  }
  process.exit(code);
}

process.on("SIGTERM", () => void stop(0));
process.on("SIGINT", () => void stop(0));
server.on("exit", (code) => void stop(code ?? 1));
