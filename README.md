# Migrate from Clerk to @udibo/oauth2 and Udibo

This repository takes the app Clerk's
[React Router quickstart](https://clerk.com/docs/react-router/getting-started/quickstart)
builds, a server-rendered React Router app that signs in with
[`@clerk/react-router`](https://clerk.com/docs/react-router/reference/overview)
and Clerk's prebuilt components. It moves the app to
[`@udibo/oauth2`](https://github.com/udibo/oauth2), still signing in through
Clerk, and then to Udibo's hosted identity service, one tagged step at a time.
Each step is a commit range you can read on its own; compare two tags to see
exactly what that step changes.

| Tag | What the app signs in with |
| --- | --- |
| `step-0-upstream` | The quickstart app: `@clerk/react-router` and Clerk |
| `step-1-udibo-package` | `@udibo/oauth2`, still against Clerk |
| `step-2-udibo-idp` | `@udibo/oauth2` against Udibo's hosted identity service |
| `step-3-user-import` | Users imported from Clerk into Udibo |

On `main`, the app uses `@udibo/oauth2` 0.133.0. For a local run, see
[Test](#test) and set `E2E_PROVIDER=local`. The older step 1–3 tags use
0.85.0 and have no local browser harness. On those tags, after building,
use `node ./build/server/index.js` with the environment described in
[Run it](#run-it). Their start script still calls the removed
`react-router-serve` binary.

## Step 0: the quickstart app

Clerk's quickstart repository has no license, so this app was rebuilt from
Clerk's published documentation as fetched on 2026-11-29, not copied.
[UPSTREAM.md](UPSTREAM.md) records each source and what it produced:

- The first commit is the quickstart, followed step by step:
  `npm create react-router@latest`, `npm install @clerk/react-router`, and
  `app/root.tsx` with `clerkMiddleware()`, `rootAuthLoader()`,
  `<ClerkProvider>` and a header that signs users in and out.
- The second commit adds the pages an app has next, each from one of the
  quickstart's "next steps" guides: a profile page whose loader protects it
  with `getAuth()` and loads the user with `clerkClient()`, a home page that
  reads the user with `useUser()`, and a sign-in page with `<SignIn />`.

As published, the app builds and runs; no application code needed a fix. The
commits after those two change only this:

- **Dependencies:** every version in `package.json` is exact, set to what the
  lockfile already resolved: `@clerk/react-router` 3.7.11 (on `@clerk/backend`
  3.33.1, `@clerk/react` 6.19.7 and `@clerk/shared` 4.50.0), React Router
  8.5.3, React 19.3.1 and Vite 8.4.0.
- **`.gitignore`:** ignores `.clerk/`, which the SDK writes in keyless mode
  (the SDK adds this line itself), and Playwright's output.
- **`.env.example`:** the variables the quickstart and the sign-in guide put
  in `.env`.
- **Tests:** the behaviour tests below, with `@playwright/test` 1.65.1 and
  `@clerk/testing` 2.3.9 as the two new development dependencies.

### Where the app touches Clerk

Every later step changes or removes one of these:

| What | Where | What it does |
| --- | --- | --- |
| `clerkMiddleware()` | `app/root.tsx:8` | Runs on every request: reads Clerk's cookies, verifies the session token and makes the result available to loaders |
| `rootAuthLoader()` | `app/root.tsx:10` | The root loader: passes the request's authentication state and the Publishable Key to the browser |
| `<ClerkProvider>` | `app/root.tsx:48` | Loads Clerk's browser SDK from the instance's Frontend API and gives the components and hooks below their state |
| `<Show when="signed-out">`, `<Show when="signed-in">` | `app/root.tsx:50`, `app/root.tsx:54` | Render their children by session state |
| `<SignInButton>`, `<SignUpButton>` | `app/root.tsx:51`–`52` | Send the browser to the sign-in page named by `CLERK_SIGN_IN_URL`, and to its `/sign-in/create` step to sign up |
| `<UserButton>` | `app/root.tsx:55` | Clerk's user menu: the account page and sign-out |
| `useUser()` | `app/routes/home.tsx:4` | Reads the signed-in user in the browser |
| `getAuth()` | `app/routes/profile.tsx:7` | Reads `isAuthenticated` and `userId` in a loader; the loader redirects a signed-out request to `/sign-in` |
| `clerkClient().users.getUser()` | `app/routes/profile.tsx:15` | Calls Clerk's Backend API with the Secret Key on each load of the page |
| `<SignIn />` | `app/routes/sign-in.tsx:7`, routed at `sign-in/*` in `app/routes.ts:5` | Clerk's sign-in and sign-up form, including its `/sign-in/factor-one` and `/sign-in/client-trust` steps |
| Environment | `.env.example` | `VITE_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `CLERK_SIGN_IN_URL` and the two fallback redirects |
| Cookies | Set by Clerk's browser SDK | `__session`, the session token; `__client_uat`, when the session last changed; and on a development instance `__clerk_db_jwt`. Each also has a copy with an instance suffix |

### What step 0 keeps from the documentation

These are the app's behaviours as Clerk's documentation builds it, kept
because the migration changes them or because they are the baseline it is
compared with:

- **The session is a one-minute token in a cookie the page's scripts can
  read.** `__session` is a JWT signed by the instance (RS256) with a 60-second
  lifetime, set by Clerk's browser SDK, not by the server, so it is not
  `HttpOnly`. The browser SDK replaces it before it expires by calling the
  instance's Frontend API.
- **The server verifies that token on every request** and trusts nothing
  else: a request whose `__session` signature is altered is signed out, with
  `x-clerk-auth-reason: token-invalid-signature`.
- **The profile page asks Clerk for the user on each load**, with the Secret
  Key, and renders the whole Backend API user object.
- **The profile page's redirect does not encode the page to return to:**
  `/profile?tab=a&view=b` redirects to
  `/sign-in?redirect_url=http://localhost:3000/profile?tab=a&view=b`, so the
  sign-in page receives `view=b` as a parameter of its own.
- **Without `CLERK_SIGN_IN_URL`, the header's buttons leave the app.** The
  quickstart on its own sends them to Clerk's hosted Account Portal pages;
  the sign-in guide's `.env` settings keep both on the app's `/sign-in` page.
- **Clerk's browser SDK is not in the lockfile.** `<ClerkProvider>` loads it
  from the instance's Frontend API when the page opens; the run recorded
  under [Tested with](#tested-with) got `@clerk/clerk-js` 6.48.1.
- **A password sign-in from a new browser asks for an emailed code** as well.
  The tests enter the code Clerk accepts for test addresses.
- **Without keys, `npm run dev` starts in Clerk's keyless mode:** the SDK
  creates a temporary Clerk application and writes its keys under `.clerk/`.
  `npm run start` has no such mode: without the keys it answers every
  request with 500.

## Step 1: `@udibo/oauth2`, still signing in through Clerk

On tags 1–3, export the settings in [Run it](#run-it), then run
`npm ci`, `npm run build` and `node ./build/server/index.js`. The tagged
`npm start` calls a binary that step 1 removed.

Step 1 removes `@clerk/react-router` and signs in with
[`@udibo/oauth2`](https://github.com/udibo/oauth2) 0.85.0 instead. Clerk stays
the identity provider. The app becomes a confidential OAuth 2.0 client of the
instance: Clerk's OAuth applications make a Clerk instance an OpenID Connect
provider, with discovery at `/.well-known/openid-configuration` on its
Frontend API.

The server is now a [Hono](https://hono.dev) app, served through
`react-router-hono-server` 4.1.15 in place of `@react-router/serve`. A
Backend-For-Frontend (`HonoBff`) runs the authorization code flow with PKCE
at `/auth/login` and `/auth/callback`, keeps the tokens on the server, and
gives the browser one opaque, `HttpOnly` session cookie.

Everything about Clerk is now configuration: `OAUTH2_ISSUER`,
`OAUTH2_CLIENT_ID`, `OAUTH2_CLIENT_SECRET` and an optional `ACCOUNT_URL`.
Step 2 changes those values, not the code.

### What replaced each Clerk touchpoint

| Step 0 | Step 1 | Where |
| --- | --- | --- |
| `clerkMiddleware()` on every request | `bff.readSession(c)` in the Hono server's `getLoadContext`, which reads the session cookie and puts the session (no tokens) in the router context | `server/index.ts`, `app/session.ts` |
| `rootAuthLoader()` | A root loader that returns that session, sent with `Cache-Control: private, no-store` | `app/root.tsx` |
| `<ClerkProvider>`, which loads Clerk's browser SDK from the Frontend API | `<OAuth2Provider>` with a `BffClient`, seeded from the root loader; nothing is loaded from Clerk | `app/root.tsx` |
| `<Show when=…>` | `useOAuth2().isAuthenticated` | `app/root.tsx` |
| `<SignInButton>` | A **Sign in** button that calls `login()`, which navigates to `/auth/login` and on to Clerk's hosted sign-in page | `app/root.tsx` |
| `<SignUpButton>` | None in the app. Clerk's hosted sign-in page links to sign-up | |
| `<UserButton>` | The user's email address, a **Manage account** link to Clerk's Account Portal (`ACCOUNT_URL`), and a **Sign out** button that calls `logout()` | `app/root.tsx` |
| `useUser()` | `useOAuth2().user`, the claims of Clerk's ID token | `app/routes/home.tsx` |
| `getAuth()` and the redirect to `/sign-in` | The session from the router context; a signed-out request redirects to `/auth/login?return_to=` with the path and query encoded | `app/routes/profile.tsx` |
| `clerkClient().users.getUser()` with the Secret Key | The ID token claims stored in the session at sign-in. The page no longer calls Clerk on each load, and shows OpenID Connect claims, not Clerk's Backend API user object | `app/routes/profile.tsx` |
| `<SignIn />` at `sign-in/*` | Removed. Clerk hosts the sign-in page | |
| `VITE_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `CLERK_SIGN_IN_URL` and the fallback redirects | `OAUTH2_ISSUER`, `OAUTH2_CLIENT_ID`, `OAUTH2_CLIENT_SECRET`, `APP_ORIGIN`, `ACCOUNT_URL` | `.env.example` |
| `__session`, `__client_uat` and `__clerk_db_jwt`, set by Clerk's browser SDK | `oauth2_session` (`__Host-oauth2_session` over HTTPS): opaque, `HttpOnly`, `SameSite=Lax`, set by the server | `server/oauth2.ts` |

The application code change is 111 lines added and 51 removed across 10 files
(`git diff --stat step-0-upstream step-1-udibo-package -- app server vite.config.ts tsconfig.json`).
Of that, `server/` is new: 49 lines.

### What changes for the user and the developer

- **Sign-in happens on Clerk's hosted pages**, not on a page in the app. The
  app can no longer style the form with Clerk's components; Clerk's Account
  Portal settings do.
- **The browser never holds a token.** The session cookie is an opaque ID
  that scripts cannot read. The server keeps the access, refresh and ID
  tokens.
- **The server trusts its own session**, not a one-minute token it verifies on
  each request. An altered cookie names no session and reads as signed out.
- **Signing out ends the app's session only.** Clerk's discovery document
  names no `end_session_endpoint`, so Clerk's own session on the Account
  Portal lasts, and the next sign-in completes without asking for a password.
  The step-0 user menu signed out of Clerk itself.
- **The session cookie is `SameSite=Lax`**, not the package's default of
  `Strict`. A `Strict` cookie set by `/auth/callback` is left off the redirect
  that follows, because the navigation started on Clerk's site, and the sign-in
  loops. That is [udibo/oauth2#273](https://github.com/udibo/oauth2/issues/273).
- **One process holds the sessions.** `MemorySessionStore` suits one server;
  several instances need a shared store or `EncryptedCookieSessionStore`.

## Step 2: Udibo's hosted identity service

Step 2 moves sign-in from Clerk to a Udibo tenant. The application code does
not change: `git diff --stat step-1-udibo-package step-2-udibo-idp -- app server vite.config.ts tsconfig.json`
is empty. The four values from step 1 now name the tenant:

| Variable | Step 1 (Clerk) | Step 2 (Udibo) |
| --- | --- | --- |
| `OAUTH2_ISSUER` | The instance's Frontend API, `https://….clerk.accounts.dev` | The tenant, `https://<tenant id>.udibo.com` |
| `OAUTH2_CLIENT_ID`, `OAUTH2_CLIENT_SECRET` | An OAuth application of the instance | A confidential, first-party application of the tenant |
| `ACCOUNT_URL` | The Account Portal's `/user` page | The tenant's `/profile` page |

What changed is the tests: they now run against either provider, chosen by
`E2E_PROVIDER` ([Test](#test)), and the **Live instance** workflow tests Clerk only.

### What changes for the user and the developer

- **Sign-in happens on the tenant's hosted pages.** They ask for a username or
  email address and then a password. The tenant's settings, not the app, decide
  which sign-in methods and which sign-up options appear.
- **The subject is a UUID**, not a `user_` ID. An app that stored Clerk user
  IDs needs a mapping; step 3 imports the users.
- **Signing out also ends the tenant's session.** The tenant binds a
  first-party application's tokens to its own login session, so when the BFF
  revokes the refresh token at sign-out, the tenant's session ends with it and
  the next sign-in asks for the password again. With Clerk, its session
  lasted.
- **`offline_access` is accepted.** Until 2026-12-11 a tenant refused it with
  `invalid_scope`, and every sign-in from this app failed. That was fixed in
  [udibo/udibo#5102](https://github.com/udibo/udibo/pull/5102), which this
  step's first live run found. The tenant issues a refresh token from the
  grant either way; the scope changes nothing.

## Step 3: move the users

Step 3 brings Clerk's users to the Udibo tenant, with their passwords, where
the destination supports the exported hash. The app does not change. What is new is
`scripts/clerk-to-udibo.ts`, which turns Clerk's user export into a file that
the tenant's dashboard import accepts.

1. **Export from Clerk.** In the Clerk Dashboard, open the instance's
   _Settings → User exports_, choose **Export users**, and download the CSV from
   the export history. Clerk may ask you to verify your identity first. Only
   this export carries password digests. The Backend API and
   `clerk migrate export` leave them out.
2. **Check account restrictions.** Use the converter on main. The historical
   step 3 tag omits bans and locks. Page through `GET /v1/users` and save the
   complete array as `clerk-users.json`. Verify both boolean fields, `banned`
   and `locked`, for each unique CSV ID. Resolve unknowns or duplicates in
   Clerk before retrying. Never fill gaps with false.
3. **Convert in a private directory.**

   ```sh
   umask 077
   node scripts/clerk-to-udibo.ts clerk-export.csv --users=clerk-users.json > users.ndjson
   ```

   Stop on any error. Either flag disables the account while keeping its
   address reserved. Compare the moving, disabled and passwordless counts
   with the preview. Reconcile skipped duplicates before confirming because
   an existing account can remain active.
4. **Import.** In the tenant's dashboard, open **Users** → **More ways to
   add** → **Import users**, choose `users.ndjson`, review the preview and
   confirm. An owner of the tenant runs
   the import; see Udibo's
   [user import guide](https://www.udibo.com/docs/identity/user-import).

### What each Clerk column becomes

| Clerk export | Udibo import record |
| --- | --- |
| `primary_email_address` | `email`, lower-cased |
| `banned` or `locked` true in matching JSON | `disabled: true` |
| that address in `verified_email_addresses` | `emailVerified: true` |
| `username`, `first_name`, `last_name` | `username`, `firstName`, `lastName` |
| `password_digest` with `password_hasher` `bcrypt`, `pbkdf2_sha256_django` or `pbkdf2_sha1_django` | `legacyCredential`. The tenant checks it at the user's first sign-in and then rehashes the password |
| `external_accounts[]` from the JSON | `identities[]`, with the provider's `oauth_` prefix removed (`oauth_google` → `google`) |
| `public_metadata` from the JSON | `metadata` |
| `id` | Nothing. Udibo gives each user a new UUID as `sub` |

### What does not come across

- **Clerk sessions.** Everyone signs in again after the switch.
- **Authenticator apps and backup codes.** The export carries `totp_secret`
  and `backup_codes`, but the import takes neither, so users enroll again.
- **Phone numbers, extra email addresses and `created_at`.** The import has no
  field for them.
- **Digests from other hashers** (`argon2`, `scrypt_firebase`, `phpass`, …).
  The converter counts those digests and omits them from the records. Check
  that each affected user can sign in with an emailed code, a social account or
  "Forgot password?".
- **The Clerk user ID.** An app that stored `user_…` IDs needs to map them to
  the new subjects, for example by email address. This app stores nothing per
  user, so it needs no mapping.

## Switch a live app over

The steps above are in teaching order. A live app switches in a different
order, because a person who exists only in Clerk can't sign in through Udibo:

1. **Register each client in Udibo.** Udibo doesn't import client IDs or
   secrets, so each client gets new ones. Here that's the one application from
   [Set up the Udibo tenant](#set-up-the-udibo-tenant).
2. **Import the users first** (step 3). Import a small test group and sign in
   as one of them before you import the rest.
3. **Make your APIs accept both issuers while clients move.** An API that
   verifies Clerk session tokens or Clerk OAuth access tokens must also accept
   Udibo's tokens. Check each token against its own issuer, keys and audience.
   This example has no API, so it doesn't test this.
4. **Move each client** by changing its `OAUTH2_ISSUER`, `OAUTH2_CLIENT_ID`,
   `OAUTH2_CLIENT_SECRET` and `ACCOUNT_URL` (step 2) and restarting it.
   Sessions don't carry over. A restart clears this example's in-memory
   sessions. A shared session store would keep sessions that hold Clerk
   tokens, and Udibo can't refresh those, so clear the store when you switch.
   Everyone signs in once more, and imported users use their Clerk password.
5. **Turn Clerk off last.** Do this once every client has moved and the tokens
   Clerk issued to them have expired. Then delete the Clerk OAuth application
   from step 1.

Keep the Clerk instance for your rollback period. Rolling back means putting
the step 1 values back. People who signed up in Udibo after the switch don't
exist in Clerk, and a password changed in Udibo doesn't work there.

## Run it

Requirements: Node.js 22.22 or later, and a Udibo tenant set up as in
[Set up the Udibo tenant](#set-up-the-udibo-tenant), with an application whose
callback URL is `http://localhost:5173/auth/callback`. To run step 1's setup
instead, use a Clerk instance set up as in
[Set up the Clerk instance](#set-up-the-clerk-instance).

```sh
npm ci
cp .env.example .env   # fill in the OAuth settings and ACCOUNT_URL and set APP_ORIGIN=http://localhost:5173
npm run dev            # the app on http://localhost:5173
```

`npm run build` and then `npm run start` serve the built app on port 3000.
`npm run start` does not read `.env`; set the same variables in its
environment, with `APP_ORIGIN=http://localhost:3000` and that origin's
callback URL registered.

## Test

```sh
npm run test:unit   # the export converter, against a synthetic Clerk export
npm run typecheck   # generates the route types, then runs tsc
npm run test:e2e    # builds the app, then signs in through the chosen identity provider in Chromium
```

`npm run test:e2e` builds the app and serves it on port 3000 (set `PORT` for
another). `E2E_PROVIDER` chooses the identity provider, `udibo`, `clerk` or
`local`. Left unset, the tests use Udibo when every `UDIBO_` variable below is
set, then Clerk when both Clerk variables are, and otherwise the local provider.

**Against the local provider,** which needs no account and no secrets, the
tests start `@udibo/oauth2`'s development identity provider
(`npx udibo-oauth2 idp dev`) on port 9400 (set `E2E_IDP_PORT` for another),
seeded from `e2e/idp.json` with one synthetic user and the app's client. The
app is served at `http://127.0.0.1:3000`, the host of the seeded callback. The
same tests run as against Clerk, except the account link test, because the
local provider has no account page.

**Against a Udibo tenant,** the tests read `UDIBO_ISSUER`, `UDIBO_CLIENT_ID`,
`UDIBO_CLIENT_SECRET`, `UDIBO_TEST_USERNAME` and `UDIBO_TEST_PASSWORD` from
the environment or `.env`, and skip every test when one is missing. They use
the tenant's application and test user as they are and create nothing. The
same tests run as against Clerk, with three differences: the subject is a
UUID, the sign-in page offers no sign-up (the test tenant's sign-up is closed),
and signing in again after signing out asks for the password.

**Against a Clerk instance,** the tests read `VITE_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` from the
environment or `.env`, and skips every test when either is missing; the app
itself uses neither. Before the server starts, `e2e/serve.ts` registers the app
as an OAuth application of the instance through Clerk's Backend API, with the
consent screen off, and deletes it when the server stops, after first deleting
any registration an earlier run left behind. The issuer and the Account Portal
URL come from the Publishable Key. Nothing stands in for Clerk:

| Test | What it pins |
| --- | --- |
| Signed out, the home page | Offers to sign in, says "Sign in to view this page", shows no sign-out button, and `/auth/session` reports no session |
| Signed out, the sign-in button | `/auth/login` answers 302 to the instance's `/oauth/authorize` with `response_type=code`, the app's callback URL, the four scopes, a `state` and an S256 code challenge; the browser lands on Clerk's hosted sign-in page, which links to sign-up |
| Signed out, the profile page | Answers 302 to `/auth/login?return_to=` with the path and query encoded; the browser lands on Clerk's sign-in form |
| A wrong password | Clerk's form shows an error and stays on Clerk's page; no session cookie is set and the profile page still redirects |
| Signing in from the profile page | Returns to the profile page with its query, which shows the ID token claims: a `user_` subject, the test user's email address and the instance as issuer. The home page then greets that subject and the header names the user |
| The session cookie | `oauth2_session` is `HttpOnly`, `SameSite=Lax` and not a JWT, and no `__session` cookie exists. `/auth/session` refuses a request without the BFF's CSRF header with 403, and with it reports the user and no token. The server answers 200 to the cookie and 302 to `/auth/login` once the cookie is altered |
| The account link | Opens Clerk's Account Portal account page with the user's email address |
| Signing out | Returns the home page to its signed-out state, removes the cookie and ends the session. Visiting the profile page then signs in again: without a password at Clerk, whose session lasts, and with one at Udibo, whose session ended too |

The tests sign in as one synthetic user,
`migrate-from-clerk+clerk_test@example.com`. Before they run, the setup
creates that user through Clerk's Backend API, or resets its password if it
exists. The password is derived from the Secret Key, so there is no third
value to configure and nothing about the user to keep in the dashboard. Clerk
never sends email to a `+clerk_test` address while the instance is in test
mode, and accepts the code `424242` for it. The setup also asks Clerk for a
[Testing Token](https://clerk.com/docs/guides/development/testing/overview#testing-tokens),
which lets an automated browser past Clerk's bot protection.

On pull requests and pushes to main, Node 22 and 24 run type checking, the
converter unit tests, the build and local Playwright tests. Local coverage
includes redirects, wrong passwords, the protected profile, session cookies,
CSRF and sign-out. It excludes the hosted account link, tenant configuration
and real provider sessions.

The separate **Live instance** workflow checks Clerk weekly, on demand and
on new releases. With no new release the test job skips. When a test is due,
if either Clerk setting is missing the summary says “Clerk not tested”
and the browser job skips. The hosted Udibo job is disabled, even if
settings are added. A local pass says nothing about hosted Udibo.

## Set up the Udibo tenant

Use a tenant that holds synthetic users only. In the tenant's dashboard, or
through the Management API:

1. **Tenant.** Create a tenant. Under **Sign-in** → **Sign-up**, close
   sign-up, so that only the test user can sign in.
2. **Application.** Add a confidential, first-party application with the
   authorization code and refresh token grants, the callback URL
   `http://localhost:3000/auth/callback` (and the one for each origin you
   serve), and `http://localhost:3000/` as a post-logout redirect. Copy its
   client ID, and create a client secret.
3. **Test user.** Add a user with a username, a password and a verified email
   address that receives no mail. Do not require multi-factor authentication
   for it.
4. **Bot challenge.** An automated browser cannot pass the sign-in page's
   challenge, so turn it off under **Sign-in** → **Protection** → **Bot
   protection**. Do this only on a tenant that holds synthetic users.

For a separate tenant test, supply these environment variables:

| Secret | Value |
| --- | --- |
| `UDIBO_ISSUER` | The tenant's issuer, `https://<tenant id>.udibo.com` |
| `UDIBO_CLIENT_ID` | The application's client ID |
| `UDIBO_CLIENT_SECRET` | The application's client secret |
| `UDIBO_TEST_USERNAME` | The test user's username |
| `UDIBO_TEST_PASSWORD` | The test user's password |

For a local run, put the same names and values in `.env`. When the
application's client secret expires, create a new one and update the secret.

## Set up the Clerk instance

Use an application whose development instance holds synthetic users only. In
the [Clerk Dashboard](https://dashboard.clerk.com/):

1. **Application.** Create an application, or use an existing one, and stay
   on its **Development** instance. A production instance needs a domain and
   has no test mode by default.
2. **Sign-in options.** _User & authentication_: **Email address** on, with
   **Password** on and **Email verification code** on. Leave username, phone
   number, first and last name, and legal consent **not required**: the tests
   create the user with an email address and a password only.
3. **No extra sign-in steps.** _Multi-factor_: do not require multi-factor
   authentication. Leave **Organizations** off, or membership optional, so
   that signing in ends with a session and not a task to complete.
4. **Test mode.** _Settings_: **Test mode** on. Every development instance
   starts with it on.
5. **Keys.** _API keys_: copy the **Publishable key** (`pk_test_…`) and add a
   **Secret key** (`sk_test_…`). The page shows a Secret Key once.

No user or OAuth application needs creating: the tests make their own. Leave
bot protection as it is; the Testing Token covers it. For a manual run, add an
OAuth application on the dashboard's OAuth applications page with the callback URL
of the origin you serve, and copy its client ID and secret into `.env`.

Then add these **repository secrets** (_Settings → Secrets and variables →
Actions_):

| Secret | Value |
| --- | --- |
| `VITE_CLERK_PUBLISHABLE_KEY` | The development instance's Publishable Key, `pk_test_…` |
| `CLERK_SECRET_KEY` | A Secret Key of the same instance, `sk_test_…` |

For a local run, put the same names and values in `.env`, which git ignores.
The workflow passes the secrets only to the steps that check for them and run
the tests, and records no Playwright trace in CI, since a trace includes what
each step typed.

## Tested with

On 2026-12-26, Node 26 with 0.133.0 passed type checking, the build, five
converter tests and eight local Playwright checks including setup. The account
link requires a hosted provider. The [scheduled run](https://github.com/udibo/migrate-from-clerk-react-router/actions/runs/51954431016)
passed all nine checks with 0.133.0 on Clerk. The Udibo job skipped because
its tenant settings were missing.

| Step | `@udibo/oauth2` | Identity provider | Node.js | Last live run |
| --- | --- | --- | --- | --- |
| 0 | not used | `@clerk/react-router` 3.7.11, `@clerk/clerk-js` 6.50.1 (served by the instance), Frontend API version 2026-11-18 | 22, 24 (CI); 24 (live run) | 2026-12-04, [manual run](https://github.com/udibo/migrate-from-clerk-react-router/actions/runs/47268488780) against the synthetic development instance: the setup and all 8 tests passed |
| 1 | 0.85.0 | The instance's OAuth application endpoints and Account Portal; `@clerk/testing` 2.3.9 in the tests only | 22, 24 (CI); 24 (live run) | 2026-12-04, [manual run](https://github.com/udibo/migrate-from-clerk-react-router/actions/runs/47271243965) against the synthetic development instance: the setup and all 8 tests passed |
| 2 | 0.85.0 | A Udibo tenant on the hosted service, version `15ace310a` | 22, 24 (CI); 26 (local run) | 2026-12-11, local run against a synthetic test tenant: the setup and all 8 tests passed. The hosted Udibo job is now disabled |
| 3 | 0.85.0 | A disposable Udibo tenant on the hosted service, version `f9b2adc91` | 22, 24 (CI); 26 (local run) | 2026-12-14, local run. A real export of the Clerk development instance imported with its bcrypt digest intact. A synthetic Clerk-format record with a bcrypt digest imported, and the app signed in as that user with the original password |
| After 3 | 0.126.0 | `@udibo/oauth2`'s local identity provider, seeded from `e2e/idp.json` | 22, 24 (CI); 26 (local run) | 2026-12-24, local run: the setup and 7 tests passed; the account link test skips, since the local provider has no account page. The **Live instance** workflow's daily check had already passed 0.126.0 against the Clerk instance |

## The generated README

The README `create-react-router` generates, unchanged except that its headings
sit one level lower:

## Welcome to React Router!

A modern, production-ready template for building full-stack React applications using React Router.

[![Open in StackBlitz](https://developer.stackblitz.com/img/open_in_stackblitz.svg)](https://stackblitz.com/github/remix-run/react-router-templates/tree/main/default)

### Features

- 🚀 Server-side rendering
- ⚡️ Hot Module Replacement (HMR)
- 📦 Asset bundling and optimization
- 🔄 Data loading and mutations
- 🔒 TypeScript by default
- 🎉 TailwindCSS for styling
- 📖 [React Router docs](https://reactrouter.com/)

### Getting Started

#### Installation

Install the dependencies:

```bash
npm install
```

#### Development

Start the development server with HMR:

```bash
npm run dev
```

Your application will be available at `http://localhost:5173`.

### Building for Production

Create a production build:

```bash
npm run build
```

### Deployment

#### Docker Deployment

To build and run using Docker:

```bash
docker build -t my-app .

# Run the container
docker run -p 3000:3000 my-app
```

The containerized application can be deployed to any platform that supports Docker, including:

- AWS ECS
- Google Cloud Run
- Azure Container Apps
- Digital Ocean App Platform
- Fly.io
- Railway

#### DIY Deployment

If you're familiar with deploying Node applications, the built-in app server is production-ready.

Make sure to deploy the output of `npm run build`

```
├── package.json
├── package-lock.json (or pnpm-lock.yaml, or bun.lockb)
├── build/
│   ├── client/    # Static assets
│   └── server/    # Server-side code
```

### Styling

This template comes with [Tailwind CSS](https://tailwindcss.com/) already configured for a simple default starting experience. You can use whatever CSS framework you prefer.

---

Built with ❤️ using React Router.
