import { backend, expectOk } from "./test-user.ts";

const NAME = "migrate-from-clerk e2e";

export interface OAuthApplication {
  id: string;
  clientId: string;
  clientSecret: string;
}

/**
 * Registers the app as a confidential OAuth client of the Clerk instance for one test run, after deleting any
 * registration an earlier run left behind.
 */
export async function createOAuthApplication(callbackUrl: string): Promise<OAuthApplication> {
  const listed = await backend("GET", "/oauth_applications?limit=100");
  await expectOk(listed, "list OAuth applications");
  const body = (await listed.json()) as { data?: { id: string; name: string }[] } | { id: string; name: string }[];
  for (const stale of (Array.isArray(body) ? body : (body.data ?? [])).filter(({ name }) => name === NAME)) {
    await deleteOAuthApplication(stale.id);
  }
  const created = await backend("POST", "/oauth_applications", {
    name: NAME,
    redirect_uris: [callbackUrl],
    scopes: "openid profile email offline_access",
    public: false,
    consent_screen_enabled: false,
  });
  await expectOk(created, "create the OAuth application");
  const { id, client_id, client_secret } = (await created.json()) as {
    id: string;
    client_id: string;
    client_secret: string;
  };
  return { id, clientId: client_id, clientSecret: client_secret };
}

export async function deleteOAuthApplication(id: string): Promise<void> {
  await expectOk(await backend("DELETE", `/oauth_applications/${id}`), "delete the OAuth application");
}
