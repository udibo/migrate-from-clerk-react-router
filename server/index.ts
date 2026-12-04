import { RouterContextProvider } from 'react-router'
import { createHonoServer } from 'react-router-hono-server/node'
import { requestLogger } from '@udibo/oauth2/hono/log'

import { sessionContext } from '../app/session'
import { bff } from './oauth2'

export default await createHonoServer({
  defaultLogger: false,
  configure(app) {
    app.use(requestLogger())
    app.route('/auth', bff.routes())
  },
  async getLoadContext(c) {
    const context = new RouterContextProvider()
    context.set(sessionContext, await bff.readSession(c))
    return context
  },
})
