import { Redis } from '@upstash/redis'

let _redis: Redis | null | 'init' = 'init'

function getRedis(env?: Record<string, string | undefined>): Redis | null {
  if (_redis !== 'init') return _redis

  const url = env?.UPSTASH_REDIS_REST_URL ?? process.env.UPSTASH_REDIS_REST_URL
  const token = env?.UPSTASH_REDIS_REST_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN

  if (!url || !token) {
    _redis = null
    return null
  }

  _redis = new Redis({ url, token })
  return _redis
}

const PROFILE_TTL = 60 * 60 // 1 hour

export async function getCachedProfile(username: string, env?: Record<string, string | undefined>): Promise<string | null> {
  const redis = getRedis(env)
  if (!redis) return null
  try {
    return await redis.get<string>(`profile:${username}`)
  } catch {
    return null
  }
}

export async function setCachedProfile(username: string, html: string, env?: Record<string, string | undefined>): Promise<void> {
  const redis = getRedis(env)
  if (!redis) return
  try {
    await redis.set(`profile:${username}`, html, { ex: PROFILE_TTL })
  } catch {}
}

export async function invalidateProfile(username: string, env?: Record<string, string | undefined>): Promise<void> {
  const redis = getRedis(env)
  if (!redis) return
  try {
    await redis.del(`profile:${username}`)
  } catch {}
}
