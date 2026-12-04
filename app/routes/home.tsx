import { useOAuth2 } from '@udibo/oauth2/react'

export default function Home() {
  const { isAuthenticated, user, isLoading } = useOAuth2()

  if (isLoading) return <div>Loading...</div>

  if (!isAuthenticated || !user) return <div>Sign in to view this page</div>

  return <div>Hello {String(user.sub)}!</div>
}
