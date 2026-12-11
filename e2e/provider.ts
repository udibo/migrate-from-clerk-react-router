/**
 * The identity provider the browser tests sign in through, chosen by `E2E_PROVIDER`.
 *
 * `clerk` is the Clerk development instance, from `VITE_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`; the test
 * server registers a Clerk OAuth application for each run. `udibo` is the Udibo test tenant, from the `UDIBO_*`
 * variables, whose application and test user already exist. Without `E2E_PROVIDER`, the tests use Udibo when its
 * variables are set, otherwise Clerk. The app itself reads only `OAUTH2_*` and `ACCOUNT_URL`: switching provider
 * changes configuration, not code.
 */
import { existsSync } from "node:fs";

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

export type ProviderName = "clerk" | "udibo";

export const providerName: ProviderName =
  env.E2E_PROVIDER === "clerk" || env.E2E_PROVIDER === "udibo"
    ? env.E2E_PROVIDER
    : UDIBO_REQUIRED.every((name) => env[name])
      ? "udibo"
      : "clerk";

const required = providerName === "udibo" ? UDIBO_REQUIRED : CLERK_REQUIRED;
export const missing = required.filter((name) => !env[name]);
export const providerConfigured = missing.length === 0;

/** The Clerk instance's Frontend API host, which the Publishable Key encodes: `pk_test_` + base64 of the host and `$`. */
function clerkFrontendApiHost(): string {
  const encoded = (env.VITE_CLERK_PUBLISHABLE_KEY ?? "").replace(/^pk_(test|live)_/, "");
  return Buffer.from(encoded, "base64").toString().replace(/\$$/, "");
}

export interface Provider {
  name: string;
  /** The `iss` of its ID tokens, and the app's `OAUTH2_ISSUER`. */
  issuer: string;
  /** Where its hosted sign-in page lives. */
  signInOrigin: string;
  signInPathPattern: RegExp;
  /** The app's `ACCOUNT_URL`: the provider's page where a user manages their account. */
  accountUrl: string;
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

export const provider: Provider = providerName === "udibo" ? udibo() : clerk();
