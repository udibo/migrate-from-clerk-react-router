import { useState } from 'react'
import { Links, Meta, Outlet, Scripts, ScrollRestoration } from 'react-router'
import { BffClient } from '@udibo/oauth2/client'
import { OAuth2Provider, useOAuth2 } from '@udibo/oauth2/react'

import type { Route } from './+types/root'
import './app.css'
import { sessionContext } from './session'

export const loader = ({ context }: Route.LoaderArgs) => ({
  session: context.get(sessionContext),
  accountUrl: process.env.ACCOUNT_URL ?? null,
})

export function headers() {
  return { 'Cache-Control': 'private, no-store' }
}

export function Layout({ children }: React.PropsWithChildren) {
  return <html lang="en">
    <head>
      <meta charSet="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <link rel="icon" href="/session.svg" />
      <Meta />
      <Links />
    </head>
    <body>
      {children}
      <ScrollRestoration />
      <Scripts />
    </body>
  </html>
}

export function ErrorBoundary() {
  return <main><h1>Unable to open this page</h1><a href="/">Return home</a></main>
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
