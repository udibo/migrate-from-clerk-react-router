import { redirect } from 'react-router'
import { sessionContext } from '../session'
import type { Route } from './+types/profile'

export function loader({ context, request }: Route.LoaderArgs) {
  const { isAuthenticated, user } = context.get(sessionContext)

  if (!isAuthenticated || !user) {
    const { pathname, search } = new URL(request.url)
    return redirect(`/auth/login?return_to=${encodeURIComponent(pathname + search)}`)
  }

  return { user }
}

export function headers() {
  return { 'Cache-Control': 'private, no-store' }
}

export default function Profile({ loaderData }: Route.ComponentProps) {
  return (
    <div>
      <h1>Profile Data</h1>
      <pre>
        <code>{JSON.stringify(loaderData, null, 2)}</code>
      </pre>
    </div>
  )
}
