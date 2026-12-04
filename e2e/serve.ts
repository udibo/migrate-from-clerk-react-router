/**
 * The test server: registers a Clerk OAuth application for this run, serves the built app as its client, and
 * deletes the registration when Playwright stops the server.
 */
import { spawn } from "node:child_process";
import { createOAuthApplication, deleteOAuthApplication } from "./oauth-application.ts";

const origin = process.env.APP_ORIGIN!;
const application = await createOAuthApplication(`${origin}/auth/callback`);

const server = spawn(process.execPath, ["build/server/index.js"], {
  stdio: "inherit",
  env: { ...process.env, OAUTH2_CLIENT_ID: application.clientId, OAUTH2_CLIENT_SECRET: application.clientSecret },
});

let stopping = false;
async function stop(code: number): Promise<never> {
  if (!stopping) {
    stopping = true;
    server.kill("SIGTERM");
    await deleteOAuthApplication(application.id).catch((error: unknown) => console.error(error));
  }
  process.exit(code);
}

process.on("SIGTERM", () => void stop(0));
process.on("SIGINT", () => void stop(0));
server.on("exit", (code) => void stop(code ?? 1));
