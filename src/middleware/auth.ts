import { createMiddleware } from 'hono/factory'
import { getAuth } from '../lib/auth'

export type AuthVariables = {
  userId: string
  userEmail: string
  userName: string
}

/** Require authenticated session — redirects to /login on failure */
export const requireAuth = createMiddleware<{ Variables: AuthVariables; Bindings: Record<string, string> }>(async (c, next) => {
  const env = c.env as Record<string, string | undefined>
  const auth = getAuth(env)
  const session = await auth.api.getSession({ headers: c.req.raw.headers })

  if (!session?.user) {
    return c.redirect('/login')
  }

  c.set('userId', session.user.id)
  c.set('userEmail', session.user.email)
  c.set('userName', session.user.name)
  await next()
})

/** Optional auth */
export const optionalAuth = createMiddleware<{ Variables: Partial<AuthVariables>; Bindings: Record<string, string> }>(async (c, next) => {
  try {
    const env = c.env as Record<string, string | undefined>
    const auth = getAuth(env)
    const session = await auth.api.getSession({ headers: c.req.raw.headers })
    if (session?.user) {
      c.set('userId', session.user.id)
      c.set('userEmail', session.user.email)
      c.set('userName', session.user.name)
    }
  } catch {}
  await next()
})
