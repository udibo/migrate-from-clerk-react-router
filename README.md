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
| `step-0-upstream` | The quickstart app: `@clerk/react-router` and Clerk _(not yet published)_ |
| `step-1-udibo-package` | `@udibo/oauth2`, still against Clerk _(not yet published)_ |
| `step-2-udibo-idp` | `@udibo/oauth2` against Udibo's hosted identity service _(not yet published)_ |
| `step-3-user-import` | Users imported from Clerk into Udibo _(not yet published)_ |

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

## Run it

Requirements: Node.js 22.22 or later, and a Clerk development instance set up
as in [Set up the Clerk instance](#set-up-the-clerk-instance).

```sh
npm ci
cp .env.example .env   # then fill in VITE_CLERK_PUBLISHABLE_KEY and CLERK_SECRET_KEY
npm run dev            # the app on http://localhost:5173
```

`npm run build` and then `npm run start` serve the built app on port 3000.
`npm run start` does not read `.env`; set the same variables in its
environment.

## Test

```sh
npm run typecheck   # generates the route types, then runs tsc
npm run test:e2e    # builds the app, then signs in through the Clerk instance in Chromium
```

`npm run test:e2e` builds the app and serves it on port 3000 (set `PORT` for
another), with `CLERK_SIGN_IN_URL=/sign-in` and both fallback redirects set to
`/`. It reads `VITE_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` from the
environment or `.env`, and skips every test when either is missing. Nothing
stands in for Clerk:

| Test | What it pins |
| --- | --- |
| Signed out, the home page | Offers to sign in or up, says "Sign in to view this page", and shows no user menu |
| Signed out, the sign-up button | Opens `/sign-in/create`, the sign-up step of the app's own sign-in page |
| Signed out, the profile page | Answers 302 to `/sign-in?redirect_url=` followed by the page's URL, unencoded, with `x-clerk-auth-status: signed-out`; the browser lands on the sign-in form |
| A wrong password | The form shows an error and stays on its password step; no `__session` cookie is set and the profile page still redirects |
| Signing in from the profile page | Returns to the profile page, which shows the user the Backend API returns: a `user_` ID and the test user's one email address. The home page then greets that ID |
| The session cookie | `__session` is readable by scripts, `SameSite=Lax`, and a JWT whose subject is the user, issuer the instance's Frontend API, authorized party the app's origin, with a `sess_` session ID and a 60-second lifetime. The server answers 200 to the browser's cookies and 302 once the token's signature is altered |
| The user menu | Names the signed-in user and opens Clerk's account page with the user's email address |
| Signing out | Returns the home page to its signed-out state, removes `__session`, and the profile page redirects again |

The tests sign in as one synthetic user,
`migrate-from-clerk+clerk_test@example.com`. Before they run, the setup
creates that user through Clerk's Backend API, or resets its password if it
exists. The password is derived from the Secret Key, so there is no third
value to configure and nothing about the user to keep in the dashboard. Clerk
never sends email to a `+clerk_test` address while the instance is in test
mode, and accepts the code `424242` for it. The setup also asks Clerk for a
[Testing Token](https://clerk.com/docs/guides/development/testing/overview#testing-tokens),
which lets an automated browser past Clerk's bot protection.

CI runs `npm run typecheck`, `npm run build` and the skipped
`npm run test:e2e` on Node 22 and 24 for every push and pull request, with no
secrets. The **Live instance** workflow runs `npm run test:e2e` against the
instance weekly and on demand, and reports that it skipped while the secrets
are missing. Its daily check for a new `@udibo/oauth2` release starts at
step 1, the first step that depends on it.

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

No user needs creating: the tests seed their own. Leave bot protection as it
is; the Testing Token covers it.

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

| Step | `@udibo/oauth2` | Clerk | Node.js | Last live run |
| --- | --- | --- | --- | --- |
| 0 | not used | `@clerk/react-router` 3.7.11, `@clerk/clerk-js` 6.50.1 (served by the instance), Frontend API version 2026-11-18 | 22, 24 (CI); 24 (live run) | 2026-12-04, [manual run](https://github.com/udibo/migrate-from-clerk-react-router/actions/runs/47268488780) against the synthetic development instance: the setup and all 8 tests passed |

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
