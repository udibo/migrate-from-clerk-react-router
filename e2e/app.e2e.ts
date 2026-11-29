import { setupClerkTestingToken } from "@clerk/testing/playwright";
import { type BrowserContext, type Page, expect, test } from "@playwright/test";
import { instanceConfigured } from "../playwright.config";
import { TEST_USER_EMAIL, testUserPassword } from "./test-user";

test.skip(!instanceConfigured, "No Clerk instance configured: set VITE_CLERK_PUBLISHABLE_KEY and CLERK_SECRET_KEY");

// Clerk accepts this code for any `+clerk_test` address while the instance is in test mode.
const TEST_VERIFICATION_CODE = "424242";

let APP: string;

test.beforeEach(async ({ page, baseURL }) => {
  APP = baseURL!;
  await setupClerkTestingToken({ page });
});

const atApp = (pathname: string) => (url: URL) => url.origin === APP && url.pathname === pathname;
const underSignIn = (url: URL) => url.origin === APP && url.pathname.startsWith("/sign-in");

async function submitIdentifier(page: Page): Promise<void> {
  await page.locator('input[name="identifier"]').fill(TEST_USER_EMAIL);
  await page.locator(".cl-formButtonPrimary").click();
  await page.waitForURL(atApp("/sign-in/factor-one"));
}

async function submitPassword(page: Page, password: string): Promise<void> {
  await page.locator('input[name="password"]').fill(password);
  await page.locator(".cl-formButtonPrimary").click();
}

/** Fills Clerk's sign-in form, and the emailed code Clerk asks a new device for. */
async function completeSignIn(page: Page): Promise<void> {
  await submitIdentifier(page);
  await submitPassword(page, testUserPassword());
  const code = page.getByLabel("Enter verification code");
  await Promise.race([page.waitForURL((url) => !underSignIn(url)), code.waitFor()]);
  if (underSignIn(new URL(page.url()))) {
    await code.pressSequentially(TEST_VERIFICATION_CODE);
    await page.waitForURL((url) => !underSignIn(url));
  }
}

async function signInFromHome(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(atApp("/sign-in"));
  await completeSignIn(page);
  await expect(page.getByRole("button", { name: "Open user menu" })).toBeVisible();
}

async function sessionCookie(context: BrowserContext): Promise<string | undefined> {
  return (await context.cookies(APP)).find((cookie) => cookie.name === "__session")?.value;
}

function claims(jwt: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString());
}

function withAlteredSignature(jwt: string): string {
  const [header, payload, signature] = jwt.split(".");
  return `${header}.${payload}.${signature[0] === "A" ? "B" : "A"}${signature.slice(1)}`;
}

async function shownProfile(page: Page): Promise<{ id: string; emailAddresses: { emailAddress: string }[] }> {
  const loaderData = JSON.parse(await page.locator("pre code").innerText());
  return JSON.parse(loaderData.user);
}

test("signed out, the home page offers to sign in or up and shows no user", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign up" })).toBeVisible();
  await expect(page.getByText("Sign in to view this page")).toBeVisible();
  await expect(page.getByRole("button", { name: "Open user menu" })).toHaveCount(0);
});

test("signed out, the sign-up button opens the sign-up step of the app's own sign-in page", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Sign up" }).click();
  await page.waitForURL(atApp("/sign-in/create"));
  await expect(page.getByRole("heading", { name: "Sign in or up route" })).toBeVisible();
});

test("signed out, the profile page redirects to the sign-in page, naming the page to return to", async ({
  page,
  request,
}) => {
  const refused = await request.get("/profile", { maxRedirects: 0 });
  expect(refused.status()).toBe(302);
  expect(refused.headers().location).toBe(`/sign-in?redirect_url=${APP}/profile`);
  expect(refused.headers()["x-clerk-auth-status"]).toBe("signed-out");

  const withQuery = await request.get("/profile?tab=a&view=b", { maxRedirects: 0 });
  expect(withQuery.headers().location).toBe(`/sign-in?redirect_url=${APP}/profile?tab=a&view=b`);

  await page.goto("/profile");
  await page.waitForURL(atApp("/sign-in"));
  expect(new URL(page.url()).searchParams.get("redirect_url")).toBe(`${APP}/profile`);
  await expect(page.getByRole("heading", { name: "Sign in or up route" })).toBeVisible();
  await expect(page.locator('input[name="identifier"]')).toBeVisible();
});

test("a wrong password keeps the visitor signed out", async ({ page, context }) => {
  await page.goto("/sign-in");
  await submitIdentifier(page);
  await submitPassword(page, `${testUserPassword()}-wrong`);
  await expect(page.locator(".cl-formFieldErrorText")).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/sign-in/factor-one");
  expect(await sessionCookie(context)).toBeUndefined();

  await page.goto("/profile");
  await page.waitForURL(atApp("/sign-in"));
});

test("signing in from the profile page returns to it and shows the user Clerk's Backend API returns", async ({
  page,
}) => {
  await page.goto("/profile");
  await page.waitForURL(atApp("/sign-in"));
  await completeSignIn(page);
  await page.waitForURL(atApp("/profile"));

  await expect(page.getByRole("heading", { name: "Profile Data" })).toBeVisible();
  const user = await shownProfile(page);
  expect(user.id).toMatch(/^user_/);
  expect(user.emailAddresses.map(({ emailAddress }) => emailAddress)).toEqual([TEST_USER_EMAIL]);

  await page.goto("/");
  await expect(page.getByText(`Hello ${user.id}!`)).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in" })).toHaveCount(0);
});

test("signing in sets Clerk's session cookie, a one-minute token the server verifies", async ({
  page,
  context,
  request,
}) => {
  await signInFromHome(page);
  await page.goto("/profile");
  const user = await shownProfile(page);

  const cookies = await context.cookies(APP);
  const session = cookies.find((cookie) => cookie.name === "__session")!;
  expect({ httpOnly: session.httpOnly, sameSite: session.sameSite }).toEqual({ httpOnly: false, sameSite: "Lax" });
  const token = claims(session.value);
  expect(token.sub).toBe(user.id);
  expect(token.iss).toBe(`https://${process.env.CLERK_FAPI}`);
  expect(token.azp).toBe(APP);
  expect(token.sid).toMatch(/^sess_/);
  expect(Number(token.exp) - Number(token.iat)).toBe(60);
  expect(Number(cookies.find((cookie) => cookie.name === "__client_uat")?.value)).toBeGreaterThan(0);

  const cookieHeader = (alter: (value: string) => string) =>
    cookies.map(({ name, value }) => `${name}=${name.startsWith("__session") ? alter(value) : value}`).join("; ");
  const accepted = await request.get("/profile", { maxRedirects: 0, headers: { Cookie: cookieHeader((value) => value) } });
  expect(accepted.status()).toBe(200);
  expect(await accepted.text()).toContain(user.id);

  const altered = await request.get("/profile", { maxRedirects: 0, headers: { Cookie: cookieHeader(withAlteredSignature) } });
  expect(altered.status()).toBe(302);
  expect(altered.headers().location).toBe(`/sign-in?redirect_url=${APP}/profile`);
  expect(altered.headers()["x-clerk-auth-reason"]).toBe("token-invalid-signature");
});

test("the user menu opens Clerk's account page for the signed-in user", async ({ page }) => {
  await signInFromHome(page);
  await page.getByRole("button", { name: "Open user menu" }).click();
  await expect(page.locator(".cl-userButtonPopoverCard")).toContainText(TEST_USER_EMAIL);
  await page.getByRole("button", { name: "Manage account" }).click();
  const account = page.locator(".cl-userProfile-root");
  await expect(account.getByRole("heading", { name: "Profile details" })).toBeVisible();
  await expect(account).toContainText(TEST_USER_EMAIL);
});

test("signing out from the user menu ends the session", async ({ page, context }) => {
  await signInFromHome(page);
  expect(await sessionCookie(context)).toBeDefined();

  await page.getByRole("button", { name: "Open user menu" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await expect(page.getByText("Sign in to view this page")).toBeVisible();
  expect(await sessionCookie(context)).toBeUndefined();

  await page.goto("/profile");
  await page.waitForURL(atApp("/sign-in"));
});
