import { setupClerkTestingToken } from "@clerk/testing/playwright";
import { type BrowserContext, type Page, expect, test } from "@playwright/test";
import { missing, provider, providerConfigured, providerName } from "./provider";
import { testUserPassword } from "./test-user";

test.skip(!providerConfigured, `No ${providerName} provider configured: set ${missing.join(", ")}`);

// Clerk accepts this code for any `+clerk_test` address while the instance is in test mode.
const CLERK_TEST_VERIFICATION_CODE = "424242";
const SESSION_COOKIE = "oauth2_session";

let APP: string;

test.beforeEach(async ({ page, baseURL }) => {
  APP = baseURL!;
  if (providerName === "clerk") await setupClerkTestingToken({ page });
});

const password = (): string => (providerName === "clerk" ? testUserPassword() : process.env.UDIBO_TEST_PASSWORD!);
const atApp = (pathname: string) => (url: URL) => url.origin === APP && url.pathname === pathname;
const atSignIn = (url: URL) => url.origin === provider.signInOrigin && provider.signInPathPattern.test(url.pathname);
const returnedWithError = (url: URL) => url.origin === APP && url.searchParams.has("error");

/** Waits for the provider's sign-in page, failing at once if the provider sent the browser back with an error. */
async function reachSignIn(page: Page): Promise<void> {
  await page.waitForURL((url) => atSignIn(url) || returnedWithError(url));
  const url = new URL(page.url());
  if (returnedWithError(url)) {
    const reason = `${url.searchParams.get("error")}: ${url.searchParams.get("error_description")}`;
    throw new Error(`${provider.name} sent the browser back with ${reason}`);
  }
}

/** Enters the identifier and password, on one page or two, as the provider asks. */
async function submitCredentials(page: Page, secret: string): Promise<void> {
  await reachSignIn(page);
  await page.locator(provider.page.identifier).fill(provider.identifier);
  const passwordField = page.locator(provider.page.password);
  if (providerName === "clerk" || !(await passwordField.isVisible())) await page.locator(provider.page.submit).click();
  await passwordField.fill(secret);
  await page.locator(provider.page.submit).click();
}

/** Signs in on the provider's hosted page, and enters the emailed code Clerk asks a new device for, until the app is back. */
async function completeSignIn(page: Page): Promise<void> {
  await submitCredentials(page, password());
  if (providerName === "clerk") {
    const code = page.getByLabel("Enter verification code");
    await Promise.race([page.waitForURL((url) => url.origin === APP), code.waitFor()]);
    if (new URL(page.url()).origin !== APP) await code.pressSequentially(CLERK_TEST_VERIFICATION_CODE);
  }
  await page.waitForURL((url) => url.origin === APP);
}

async function signInFromHome(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in" }).click();
  await completeSignIn(page);
  await page.waitForURL(atApp("/"));
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
}

async function sessionCookie(context: BrowserContext): Promise<string | undefined> {
  return (await context.cookies(APP)).find((cookie) => cookie.name === SESSION_COOKIE)?.value;
}

async function shownProfile(page: Page): Promise<{ sub: string; email: string; [claim: string]: unknown }> {
  return JSON.parse(await page.locator("pre code").innerText()).user;
}

test("signed out, the home page offers to sign in and shows no user", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await expect(page.getByText("Sign in to view this page")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out" })).toHaveCount(0);
  expect(await (await request.get("/auth/session")).json()).toEqual({ isAuthenticated: false, user: null });
});

test("signed out, the sign-in button starts an authorization code flow with PKCE at the provider", async ({
  page,
  request,
}) => {
  const login = await request.get("/auth/login?return_to=%2F", { maxRedirects: 0 });
  expect(login.status()).toBe(302);
  const authorize = new URL(login.headers().location);
  const discovery = await request.get(`${provider.issuer}/.well-known/openid-configuration`);
  expect(`${authorize.origin}${authorize.pathname}`).toBe((await discovery.json()).authorization_endpoint);
  expect(Object.fromEntries(authorize.searchParams)).toMatchObject({
    response_type: "code",
    redirect_uri: `${APP}/auth/callback`,
    scope: "openid profile email offline_access",
    code_challenge_method: "S256",
  });
  expect(authorize.searchParams.get("client_id")).toBeTruthy();
  expect(authorize.searchParams.get("state")).toBeTruthy();
  expect(authorize.searchParams.get("code_challenge")).toMatch(/^[\w-]{43}$/);

  await page.goto("/");
  await page.getByRole("button", { name: "Sign in" }).click();
  await reachSignIn(page);
  await expect(page.locator(provider.page.identifier)).toBeVisible();
  await expect(page.getByRole("link", { name: /sign up|create account/i })).toHaveCount(provider.offersSignUp ? 1 : 0);
});

test("signed out, the profile page redirects to the app's sign-in route, naming the page to return to", async ({
  page,
  request,
}) => {
  const refused = await request.get("/profile", { maxRedirects: 0 });
  expect(refused.status()).toBe(302);
  expect(refused.headers().location).toBe("/auth/login?return_to=%2Fprofile");

  const withQuery = await request.get("/profile?tab=a&view=b", { maxRedirects: 0 });
  expect(withQuery.headers().location).toBe("/auth/login?return_to=%2Fprofile%3Ftab%3Da%26view%3Db");

  await page.goto("/profile");
  await reachSignIn(page);
  await expect(page.locator(provider.page.identifier)).toBeVisible();
});

test("a wrong password keeps the visitor signed out", async ({ page, context }) => {
  await page.goto("/profile");
  await submitCredentials(page, `${password()}-wrong`);
  await expect(page.locator(provider.page.error)).toBeVisible();
  expect(atSignIn(new URL(page.url()))).toBe(true);
  expect(await sessionCookie(context)).toBeUndefined();

  await page.goto("/profile");
  await reachSignIn(page);
});

test("signing in from the profile page returns to it and shows the user's ID token claims", async ({ page }) => {
  await page.goto("/profile?tab=a");
  await completeSignIn(page);
  await page.waitForURL((url) => atApp("/profile")(url) && url.search === "?tab=a");

  await expect(page.getByRole("heading", { name: "Profile Data" })).toBeVisible();
  const user = await shownProfile(page);
  expect(user.sub).toMatch(provider.subjectPattern);
  expect(user.email).toBe(provider.email);
  expect(user.iss).toBe(provider.issuer);

  await page.goto("/");
  await expect(page.getByText(`Hello ${user.sub}!`)).toBeVisible();
  await expect(page.locator("header")).toContainText(provider.email);
  await expect(page.getByRole("button", { name: "Sign in" })).toHaveCount(0);
});

test("signing in sets an opaque HttpOnly session cookie; the tokens stay on the server, and the session probe asks for a CSRF header", async ({
  page,
  context,
  request,
}) => {
  await signInFromHome(page);
  await page.goto("/profile");
  const user = await shownProfile(page);

  const cookies = await context.cookies(APP);
  const session = cookies.find((cookie) => cookie.name === SESSION_COOKIE)!;
  expect({ httpOnly: session.httpOnly, sameSite: session.sameSite }).toEqual({ httpOnly: true, sameSite: "Lax" });
  expect(session.value.split(".")).not.toHaveLength(3);
  expect(cookies.map(({ name }) => name).filter((name) => name.startsWith("__session"))).toEqual([]);

  const unmarked = await page.evaluate(() => fetch("/auth/session").then((response) => response.status));
  expect(unmarked).toBe(403);
  const probe = await page.evaluate(() =>
    fetch("/auth/session", { headers: { "x-csrf": "1" } }).then((response) => response.text()),
  );
  expect(JSON.parse(probe)).toMatchObject({ isAuthenticated: true, user: { sub: user.sub, email: provider.email } });
  expect(probe).not.toMatch(/access_?token|refresh_?token|id_?token/i);

  const withCookie = (value: string) => ({ maxRedirects: 0, headers: { Cookie: `${SESSION_COOKIE}=${value}` } });
  const accepted = await request.get("/profile", withCookie(session.value));
  expect(accepted.status()).toBe(200);
  expect(await accepted.text()).toContain(user.sub);

  const altered = await request.get("/profile", withCookie(`${session.value.slice(0, -1)}${session.value.endsWith("A") ? "B" : "A"}`));
  expect(altered.status()).toBe(302);
  expect(altered.headers().location).toBe("/auth/login?return_to=%2Fprofile");
});

test("the account link opens the provider's account page for the signed-in user", async ({ page }) => {
  await signInFromHome(page);
  await page.getByRole("link", { name: "Manage account" }).click();
  await page.waitForURL((url) => url.origin === new URL(provider.accountUrl).origin);
  if (providerName === "clerk") {
    const account = page.locator(".cl-userProfile-root");
    await expect(account.getByRole("heading", { name: "Profile details" })).toBeVisible();
    await expect(account).toContainText(provider.email);
  } else {
    await expect(page.getByRole("main")).toContainText(provider.email);
  }
});

test("signing out ends the app's session; signing in again asks for a password only where the provider's session ended too", async ({
  page,
  context,
}) => {
  await signInFromHome(page);
  expect(await sessionCookie(context)).toBeDefined();

  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL(atApp("/"));
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await expect(page.getByText("Sign in to view this page")).toBeVisible();
  expect(await sessionCookie(context)).toBeUndefined();
  const probe = await page.evaluate(() => fetch("/auth/session").then((response) => response.json()));
  expect(probe).toEqual({ isAuthenticated: false, user: null });

  await page.goto("/profile");
  if (!provider.keepsSessionAfterSignOut) await completeSignIn(page);
  await page.waitForURL(atApp("/profile"));
  expect((await shownProfile(page)).email).toBe(provider.email);
});
