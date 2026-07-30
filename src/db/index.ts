import { Pool } from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { env } from '../config/env'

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
})

export const db = drizzle(pool)
