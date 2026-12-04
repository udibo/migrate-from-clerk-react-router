import { DirectClient } from '@udibo/oauth2/client'
import { HonoBff, MemoryAuthRequestStorageFactory, MemorySessionStore } from '@udibo/oauth2/hono/bff'

function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`Set ${name}; see .env.example`)
  return value
}

const appOrigin = new URL(process.env.APP_ORIGIN ?? `http://localhost:${process.env.PORT ?? 3000}`).origin

/**
 * The Backend-For-Frontend the browser signs in through, at `/auth/login`,
 * `/auth/callback`, `/auth/logout` and `/auth/session`. It is a confidential
 * client of the identity provider named by `OAUTH2_ISSUER` and keeps the
 * tokens on the server; the browser holds only an opaque session cookie.
 */
export const bff = new HonoBff({
  client: new DirectClient({
    issuer: required('OAUTH2_ISSUER'),
    clientId: required('OAUTH2_CLIENT_ID'),
    clientSecret: required('OAUTH2_CLIENT_SECRET'),
    redirectUri: `${appOrigin}/auth/callback`,
  }),
  scope: 'openid profile email offline_access',
  sessionStore: new MemorySessionStore(),
  authRequestStorage: new MemoryAuthRequestStorageFactory(),
  defaultReturnTo: '/',
  cookie: { secure: appOrigin.startsWith('https:'), sameSite: 'Lax' },
})
