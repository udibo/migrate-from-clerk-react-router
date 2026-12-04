import { useState } from 'react'
import { isRouteErrorResponse, Links, Meta, Outlet, Scripts, ScrollRestoration } from 'react-router'
import { BffClient } from '@udibo/oauth2/client'
import { OAuth2Provider, useOAuth2 } from '@udibo/oauth2/react'

import type { Route } from './+types/root'
import stylesheet from './app.css?url'
import { sessionContext } from './session'

export const loader = ({ context }: Route.LoaderArgs) => ({
  session: context.get(sessionContext),
  accountUrl: process.env.ACCOUNT_URL ?? null,
})

export function headers() {
  return { 'Cache-Control': 'private, no-store' }
}

export const links: Route.LinksFunction = () => [
  { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
  {
    rel: 'preconnect',
    href: 'https://fonts.gstatic.com',
    crossOrigin: 'anonymous',
  },
  {
    rel: 'stylesheet',
    href: 'https://fonts.googleapis.com/css2?family=Inter:ital,opsz,wght@0,14..32,100..900;1,14..32,100..900&display=swap',
  },
  { rel: 'stylesheet', href: stylesheet },
]

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  )
}

function AuthStatus({ accountUrl }: { accountUrl: string | null }) {
  const { isAuthenticated, user, login, logout } = useOAuth2()

  if (!isAuthenticated) {
    return (
      <button type="button" onClick={() => login({ returnTo: location.pathname + location.search })}>
        Sign in
      </button>
    )
  }

  return (
    <>
      <span>{String(user?.email ?? user?.sub ?? '')}</span>
      {accountUrl && <a href={accountUrl}>Manage account</a>}
      <button type="button" onClick={() => logout({ returnTo: '/' })}>
        Sign out
      </button>
    </>
  )
}

export default function App({ loaderData }: Route.ComponentProps) {
  const [client] = useState(() => new BffClient())
  return (
    <OAuth2Provider client={client} initialState={loaderData.session}>
      <header className="flex items-center justify-center gap-4 py-8 px-4">
        <AuthStatus accountUrl={loaderData.accountUrl} />
      </header>
      <Outlet />
    </OAuth2Provider>
  )
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let message = 'Oops!'
  let details = 'An unexpected error occurred.'
  let stack: string | undefined

  if (isRouteErrorResponse(error)) {
    message = error.status === 404 ? '404' : 'Error'
    details =
      error.status === 404 ? 'The requested page could not be found.' : error.statusText || details
  } else if (import.meta.env.DEV && error && error instanceof Error) {
    details = error.message
    stack = error.stack
  }

  return (
    <main className="pt-16 p-4 container mx-auto">
      <h1>{message}</h1>
      <p>{details}</p>
      {stack && (
        <pre className="w-full p-4 overflow-x-auto">
          <code>{stack}</code>
        </pre>
      )}
    </main>
  )
}
