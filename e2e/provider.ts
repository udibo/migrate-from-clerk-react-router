/**
 * The identity provider the browser tests sign in through, chosen by `E2E_PROVIDER`.
 *
 * `clerk` is the Clerk development instance, from `VITE_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`; the test
 * server registers a Clerk OAuth application for each run. `udibo` is the Udibo test tenant, from the `UDIBO_*`
 * variables, whose application and test user already exist. `local` is `@udibo/oauth2`'s local identity provider,
 * seeded from `e2e/idp.json` and started by `playwright.config.ts`, which needs no account and no secrets. Without
 * `E2E_PROVIDER`, the tests use Udibo when its variables are set, then Clerk when its are, and otherwise the local
 * provider. The app itself reads only `OAUTH2_*` and `ACCOUNT_URL`: switching provider changes configuration, not code.
 */
import { existsSync, readFileSync } from "node:fs";
import { testUserPassword } from "./test-user.ts";

if (existsSync(".env")) process.loadEnvFile(".env");

const env = process.env;

export const CLERK_REQUIRED = ["VITE_CLERK_PUBLISHABLE_KEY", "CLERK_SECRET_KEY"];
export const UDIBO_REQUIRED = [
  "UDIBO_ISSUER",
  "UDIBO_CLIENT_ID",
  "UDIBO_CLIENT_SECRET",
  "UDIBO_TEST_USERNAME",
  "UDIBO_TEST_PASSWORD",
];

export type ProviderName = "clerk" | "udibo" | "local";

export const LOCAL_ISSUER = `http://127.0.0.1:${env.E2E_IDP_PORT ?? 9400}`;

export const providerName: ProviderName =
  env.E2E_PROVIDER === "clerk" || env.E2E_PROVIDER === "udibo" || env.E2E_PROVIDER === "local"
    ? env.E2E_PROVIDER
    : UDIBO_REQUIRED.every((name) => env[name])
      ? "udibo"
      : CLERK_REQUIRED.every((name) => env[name])
        ? "clerk"
        : "local";

const required = providerName === "udibo" ? UDIBO_REQUIRED : providerName === "clerk" ? CLERK_REQUIRED : [];
export const missing = required.filter((name) => !env[name]);
export const providerConfigured = missing.length === 0;

/** The Clerk instance's Frontend API host, which the Publishable Key encodes: `pk_test_` + base64 of the host and `$`. */
function clerkFrontendApiHost(): string {
  const encoded = (env.VITE_CLERK_PUBLISHABLE_KEY ?? "").replace(/^pk_(test|live)_/, "");
  return Buffer.from(encoded, "base64").toString().replace(/\$$/, "");
}

export interface Provider {
  name: string;
  /** Where the app is served. The local provider's tests use `127.0.0.1`, the host of its seeded callback. */
  appHost: string;
  /** The `iss` of its ID tokens, and the app's `OAUTH2_ISSUER`. */
  issuer: string;
  /** Where its hosted sign-in page lives. */
  signInOrigin: string;
  signInPathPattern: RegExp;
  /** The app's `ACCOUNT_URL`: the provider's page where a user manages their account, if it has one. */
  accountUrl: string;
  hasAccountPage: boolean;
  /** The test user's password. */
  password: () => string;
  /** The test user's sign-in identifier and the email address its ID token carries. */
  identifier: string;
  email: string;
  subjectPattern: RegExp;
  /** Whether the hosted sign-in page links to sign-up. The Udibo test tenant's sign-up is closed. */
  offersSignUp: boolean;
  /**
   * Whether the provider's own session outlives the app's sign-out. Clerk's does. A Udibo tenant binds a
   * first-party application's tokens to its login session, so revoking them at sign-out ends that session too.
   */
  keepsSessionAfterSignOut: boolean;
  page: { identifier: string; password: string; submit: string; error: string };
}

function clerk(): Provider {
  const host = clerkFrontendApiHost();
  const accountPortal = `https://${host.replace(/\.clerk\.accounts\.dev$/, ".accounts.dev")}`;
  const email = "migrate-from-clerk+clerk_test@example.com";
  return {
    name: "Clerk",
    appHost: "localhost",
    hasAccountPage: true,
    password: testUserPassword,
    issuer: `https://${host}`,
    signInOrigin: accountPortal,
    signInPathPattern: /^\/sign-in/,
    accountUrl: `${accountPortal}/user`,
    identifier: email,
    email,
    subjectPattern: /^user_/,
    offersSignUp: true,
    keepsSessionAfterSignOut: true,
    page: {
      identifier: 'input[name="identifier"]',
      password: 'input[name="password"]',
      submit: ".cl-formButtonPrimary",
      error: ".cl-formFieldErrorText",
    },
  };
}

function udibo(): Provider {
  const issuer = (env.UDIBO_ISSUER ?? "").replace(/\/$/, "");
  const origin = issuer ? new URL(issuer).origin : "";
  return {
    name: "Udibo",
    appHost: "localhost",
    hasAccountPage: true,
    password: () => env.UDIBO_TEST_PASSWORD!,
    issuer,
    signInOrigin: origin,
    signInPathPattern: /^\/sign-in/,
    accountUrl: `${origin}/profile`,
    identifier: env.UDIBO_TEST_USERNAME ?? "",
    email: env.UDIBO_TEST_EMAIL ?? "migrate-from-clerk-test@example.com",
    subjectPattern: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    offersSignUp: false,
    keepsSessionAfterSignOut: false,
    page: {
      identifier: 'input[name="identifier"]',
      password: 'input[name="password"]',
      submit: 'form:has(input[name="intent"][value="sign-in"]) button[type="submit"]',
      error: 'form:has(input[name="intent"][value="sign-in"]) [role="alert"]',
    },
  };
}

/** The seed the local provider starts from, and the client the app signs in as. */
export const localSeed = JSON.parse(readFileSync(new URL("./idp.json", import.meta.url), "utf8"));

function local(): Provider {
  const [user] = localSeed.users;
  return {
    name: "the local identity provider",
    appHost: "127.0.0.1",
    hasAccountPage: false,
    password: () => user.password,
    issuer: LOCAL_ISSUER,
    signInOrigin: LOCAL_ISSUER,
    signInPathPattern: /^\/(authorize|login)/,
    accountUrl: `${LOCAL_ISSUER}/`,
    identifier: user.username,
    email: user.claims.email,
    subjectPattern: new RegExp(`^${user.id}$`),
    offersSignUp: false,
    keepsSessionAfterSignOut: true,
    page: { identifier: "#username", password: "#password", submit: "#sign-in", error: "#sign-in-error" },
  };
}

const providers = { clerk, udibo, local };
export const provider: Provider = providers[providerName]();
