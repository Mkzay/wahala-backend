import { Pool } from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { env } from '../config/env'
import { logger } from '../config/logger'

function getConnectionString(): string {
  let url = env.DATABASE_URL
  if (url.includes('sslmode=require')) {
    url = url.replace('sslmode=require', 'sslmode=verify-full')
  } else if (!url.includes('sslmode=') && url.includes('neon.tech')) {
    url += (url.includes('?') ? '&' : '?') + 'sslmode=verify-full'
  }
  return url
}

const pool = new Pool({
  connectionString: getConnectionString(),
  ssl: env.NODE_ENV === 'production' ? { rejectUnauthorized: true } : undefined,
  connectionTimeoutMillis: 30000,
  idleTimeoutMillis: 30000,
  max: 10,
})

pool.on('error', (err) => {
  logger.error({ err }, 'Database pool error')
})

export async function pingDatabase(): Promise<void> {
  try {
    const client = await pool.connect()
    await client.query('SELECT 1')
    client.release()
    logger.debug('Database ping successful')
  } catch (err) {
    logger.warn({ err }, 'Database ping failed')
  }
}

export async function startKeepAlive(): Promise<void> {
  await pingDatabase()
  setInterval(pingDatabase, 5 * 60 * 1000)
}

export const db = drizzle(pool)
