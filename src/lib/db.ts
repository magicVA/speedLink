import { createClient } from '@libsql/client'

type DbClient = ReturnType<typeof createClient>

// Cache per URL to avoid multiple connections
const _clients: Map<string, DbClient> = new Map()

export function getDb(env?: Record<string, string | undefined>): DbClient {
  // Try bindings first (Cloudflare Workers), then process.env (Node.js / local)
  const url = env?.TURSO_DATABASE_URL ?? process.env.TURSO_DATABASE_URL
  const authToken = env?.TURSO_AUTH_TOKEN ?? process.env.TURSO_AUTH_TOKEN

  if (!url) throw new Error('TURSO_DATABASE_URL is not set')

  const key = url
  if (_clients.has(key)) return _clients.get(key)!

  const client = createClient({ url, authToken: authToken ?? undefined })
  _clients.set(key, client)
  return client
}

export type { DbClient }
