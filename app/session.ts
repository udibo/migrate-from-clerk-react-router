import { createContext } from 'react-router'
import type { SessionState } from '@udibo/oauth2/client'

/** The signed-in session `server/index.ts` reads from the request's cookie, with no tokens in it. */
export const sessionContext = createContext<SessionState>()
