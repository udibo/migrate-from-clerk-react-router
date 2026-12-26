# Upstream

The original starting point is what Clerk's
[React Router quickstart](https://clerk.com/docs/react-router/getting-started/quickstart)
produces when its manual steps are followed as published. It was rebuilt from
the documentation, not copied from a repository.

- Source: https://clerk.com/docs/react-router/getting-started/quickstart
  (the manual steps, also served as
  https://clerk.com/docs/react-router/getting-started/quickstart.md?manual=1).
- Fetched: 2026-11-29.
- Not used: Clerk's `clerk/clerk-react-router-quickstart` repository. It has
  no license, so none of its files were opened, copied or adapted.
- Not used: the `clerk init` command the same page offers as an alternative.
  The manual steps say exactly what each file contains.

## What the steps produced

| Quickstart step | What was run or written | Result |
| --- | --- | --- |
| 1. Create a new React app using React Router | `npm create react-router@latest clerk-react-router` | `create-react-router` 8.5.3 wrote every file here except this one, with React Router 8.5.3 and React 19.3.1 |
| 2. Install `@clerk/react-router` | `npm install @clerk/react-router` | `@clerk/react-router` 3.7.11 (with `@clerk/backend` 3.33.1, `@clerk/react` 6.19.7 and `@clerk/shared` 4.50.0) in `package.json` and `package-lock.json` |
| 3. Set your Clerk API keys | Nothing committed | The keys go in `.env`, which the generated `.gitignore` ignores |
| 4. Add `clerkMiddleware()` and `rootAuthLoader()` | Superseded by step 5, which replaces the same file | |
| 5. Add `<ClerkProvider>` and Clerk components | `app/root.tsx` replaced with the step's code block, as published | `app/root.tsx` |
| 6–7. Run the project, create a user | Nothing to commit | |

The quickstart asks for the `v8_middleware` future flag only on React Router
v7. The generated app is on v8, so `react-router.config.ts` is as generated.

Every file other than `app/root.tsx`, `package.json`, `package-lock.json` and
this one is exactly what `create-react-router` generated, including its
`README.md` and the `.agents/` directory it adds. Later commits record every
change made to them.

## Pages added from Clerk's guides

The quickstart ends with a header that signs users in and out. Its "next
steps" guides add the pages an app usually has next, and the second commit
follows two of them, fetched the same day:

| Guide | File | What was written |
| --- | --- | --- |
| [Read user data](https://clerk.com/docs/react-router/guides/users/reading), _Server data loading_ | `app/routes/profile.tsx` | The guide's code block: a loader that calls `getAuth()`, redirects a signed-out visitor to `/sign-in`, and loads the user with `clerkClient()` |
| [Read user data](https://clerk.com/docs/react-router/guides/users/reading), _`useUser()`_ | `app/routes/home.tsx` | The guide's code block, replacing the generated home page |
| [Build your own sign-in-or-up page](https://clerk.com/docs/react-router/guides/development/custom-sign-in-or-up-page) | `app/routes/sign-in.tsx`, `app/routes.ts` | The guide's two code blocks. The profile page's redirect needs this page to exist |

One line is not from a guide: the `profile` entry in `app/routes.ts`, which
the first guide leaves to the reader. The second guide's `.env` settings
(`CLERK_SIGN_IN_URL` and the two fallback redirects) are not committed, like
the keys.

## Origins of the historical steps

- `create-react-router`, which generated the app, is published under the MIT
  license (https://github.com/remix-run/react-router). The template it
  downloads comes from https://github.com/remix-run/react-router-templates
  (`default`, at `338a991a4c4d2474ea8d3699cfcd5a77a27c9424` on the day above).
- The original contents of `app/root.tsx`, and of the files in the table above, are
  code blocks from Clerk's public documentation.

The historical tags are unchanged. On main the agent guidance under
`.agents/skills/react-router` matches the [MIT-licensed](LICENSE.create-react-router.md)
`create-react-router@8.5.3` package.

## React Router setup

The [template repository](https://github.com/remix-run/react-router-templates)
has no license file. The CLI license alone does not establish permission
to redistribute the starter. This tree uses its own sign-in home page,
styles and arrow icon in place of the welcome screen, logos and favicon.
The container and ignore files were written for this app.

The configuration and document layout were written using the
[MIT-licensed React Router](https://github.com/remix-run/react-router/blob/main/LICENSE.md)
documentation for [installation](https://reactrouter.com/start/framework/installation),
[SSR](https://reactrouter.com/api/framework-conventions/react-router.config.ts),
[root layouts](https://reactrouter.com/api/framework-conventions/root.tsx)
and [route types](https://reactrouter.com/explanation/type-safety).
