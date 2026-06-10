import { betterAuth } from 'better-auth'
import { createClient } from '@libsql/client'
import { LibsqlDialect } from '@libsql/kysely-libsql'
import { Kysely } from 'kysely'

type AuthEnv = Record<string, string | undefined>

const _authCache: Map<string, ReturnType<typeof betterAuth>> = new Map()

export function getAuth(env?: AuthEnv) {
  const url = env?.TURSO_DATABASE_URL ?? process.env.TURSO_DATABASE_URL ?? ''
  const authToken = env?.TURSO_AUTH_TOKEN ?? process.env.TURSO_AUTH_TOKEN
  const secret = env?.BETTER_AUTH_SECRET ?? process.env.BETTER_AUTH_SECRET ?? 'dev-secret-change-in-production'
  const baseURL = env?.BETTER_AUTH_URL ?? process.env.BETTER_AUTH_URL ?? 'http://localhost:3000'

  const cacheKey = `${url}::${secret}`
  if (_authCache.has(cacheKey)) return _authCache.get(cacheKey)!

  // Use Kysely with LibSQL dialect — the correct way for better-auth + Turso
  const kyselyDb = new Kysely<any>({
    dialect: new LibsqlDialect({
      url,
      authToken: authToken ?? undefined,
    }),
  })

  const auth = betterAuth({
    database: {
      db: kyselyDb,
      type: 'sqlite',
    },
    secret,
    baseURL,
    emailAndPassword: { enabled: true },
    socialProviders: {
      google: {
        clientId: env?.GOOGLE_CLIENT_ID ?? process.env.GOOGLE_CLIENT_ID ?? '',
        clientSecret: env?.GOOGLE_CLIENT_SECRET ?? process.env.GOOGLE_CLIENT_SECRET ?? '',
        enabled: !!(
          (env?.GOOGLE_CLIENT_ID ?? process.env.GOOGLE_CLIENT_ID) &&
          (env?.GOOGLE_CLIENT_SECRET ?? process.env.GOOGLE_CLIENT_SECRET)
        ),
      },
    },
    session: { expiresIn: 60 * 60 * 24 * 7 },
  })

  _authCache.set(cacheKey, auth)
  return auth
}
