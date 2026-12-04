import { createHmac } from "node:crypto";

const BACKEND_API = "https://api.clerk.com/v1";

export const TEST_USER_EMAIL = "migrate-from-clerk+clerk_test@example.com";

/** The test user's password, derived from the instance's Secret Key so that no run needs a third secret. */
export function testUserPassword(): string {
  return createHmac("sha256", process.env.CLERK_SECRET_KEY!).update(TEST_USER_EMAIL).digest("base64url");
}

export async function backend(method: string, path: string, body?: unknown): Promise<Response> {
  return fetch(`${BACKEND_API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.CLERK_SECRET_KEY}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

export async function expectOk(response: Response, action: string): Promise<void> {
  if (response.ok) return;
  const { errors } = (await response.json().catch(() => ({}))) as { errors?: { code: string; message: string }[] };
  const reasons = errors?.map((error) => `${error.code}: ${error.message}`).join("; ") ?? "no error body";
  throw new Error(`Clerk's Backend API refused to ${action} (${response.status}): ${reasons}`);
}

/** Creates the synthetic test user in the instance, or resets its password, and returns its ID. */
export async function seedTestUser(): Promise<string> {
  const password = testUserPassword();
  const found = await backend("GET", `/users?email_address=${encodeURIComponent(TEST_USER_EMAIL)}`);
  await expectOk(found, "list users");
  const [existing] = (await found.json()) as { id: string }[];
  if (existing) {
    const updated = await backend("PATCH", `/users/${existing.id}`, { password, skip_password_checks: true });
    await expectOk(updated, "reset the test user's password");
    return existing.id;
  }
  const created = await backend("POST", "/users", {
    email_address: [TEST_USER_EMAIL],
    password,
    skip_password_checks: true,
  });
  await expectOk(created, "create the test user");
  return ((await created.json()) as { id: string }).id;
}
